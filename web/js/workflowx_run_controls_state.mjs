export const STOP = "StopX";
export const SOURCE = "Image SourceX";
export const TARGET = "Image TargetX";
export const CONTROL = "WorkflowX_RunControls";
export const LOADERS = new Set(["LoadImage", "WorkflowX_LoadImageX", "WorkflowX_LoadImageXAdv"]);
export const SOURCES = new Set([...LOADERS, "SaveImage", "PreviewImage"]);
export const SELECT = "workflowx_selection";
export const CAPTURE_METADATA = "workflowx_source_history";
export const LAST_OUTPUT = "last_output";
export const SAME_RUN = "same_run";

export function transferMode(node) {
  return node.properties?.workflowx_transfer_mode === SAME_RUN ? SAME_RUN : LAST_OUTPUT;
}

function isActive(record) {
  return record && ![2, 4].includes(record.node.mode)
    && !(record.ancestors ?? []).some(({ node }) => [2, 4].includes(node.mode));
}

function transferPairs(records) {
  const find = (selection) => records.find((r) => r.executionId === selection?.executionId && r.node.type === selection?.type);
  return records.filter((r) => r.node.type === TARGET && isActive(r)).flatMap((marker) => {
    const sourceMarker = find(marker.node.properties?.workflowx_source);
    const source = sourceMarker?.node.type === SOURCE && isActive(sourceMarker)
      ? find(sourceMarker.node.properties?.[SELECT]) : undefined;
    const target = find(marker.node.properties?.[SELECT]);
    if (!LOADERS.has(target?.node.type)) return [];
    return [{ marker, sourceMarker, source, target }];
  });
}

function activeStops(records, reachable, selective) {
  if (selective) return [];
  return records.filter((r) => r.node.type === STOP && isActive(r))
    .map((r) => records.find((candidate) => candidate.executionId === r.node.properties?.[SELECT]?.executionId &&
      candidate.node.type === r.node.properties?.[SELECT]?.type))
    .filter((r) => isActive(r) && reachable.has(r.executionId)).map((r) => r.executionId);
}

export async function planTargetTransfers(prompt, records, { selective = false, outputIds = [], checkImages, compileSource } = {}) {
  const reachable = new Set(outputIds.flatMap((id) => [...upstream(prompt, id)]));
  const pairs = transferPairs(records);
  const paths = new Set();
  for (const { marker, target } of pairs) {
    if (transferMode(marker.node) === SAME_RUN) continue;
    const loader = prompt[target.executionId];
    const image = loader?.inputs?.image;
    if (reachable.has(target.executionId) && loader?.class_type === target.node.type && typeof image === "string" && image.trim()) paths.add(image);
  }
  const validPaths = paths.size ? await checkImages([...paths]) : new Set();
  const relays = [], lastOutputs = [], placeholders = [];
  const stops = activeStops(records, reachable, selective);
  const missing = (target) => {
    const loader = prompt[target.executionId];
    const image = loader?.inputs?.image;
    return reachable.has(target.executionId) && loader?.class_type === target.node.type &&
      !Array.isArray(image) && !validPaths.has(image);
  };
  // Follow native links AND missing mailboxes backwards from each stop.
  // Explicit same-run producers remain prerequisites even on separate branches.
  const required = new Set();
  if (stops.length) {
    const sources = new Map();
    const pending = [...stops];
    for (const { marker, target, source } of pairs) {
      if (!source) continue;
      if (transferMode(marker.node) === SAME_RUN && reachable.has(target.executionId)) pending.push(source.executionId);
      else if (missing(target)) sources.set(target.executionId, source.executionId);
    }
    while (pending.length) {
      const id = pending.pop();
      if (required.has(id)) continue;
      for (const parent of upstream(prompt, id)) {
        required.add(parent);
        if (sources.has(parent)) pending.push(sources.get(parent));
      }
    }
  }
  const destinations = new Set();
  for (const { marker, sourceMarker, source, target } of pairs) {
    const loader = prompt[target.executionId];
    const supportedSource = SOURCES.has(source?.node.type);
    const producerQueued = supportedSource && reachable.has(source.executionId) &&
      (selective || isActive(source));
    const loaderQueued = reachable.has(target.executionId) && loader?.class_type === target.node.type;
    // Linked images are validated by ComfyUI as part of the selected graph.
    const deferred = stops.length && transferMode(marker.node) === LAST_OUTPUT && missing(target) &&
      !required.has(target.executionId) && !required.has(source?.executionId) && supportedSource && isActive(source);
    const wantsRelay = !deferred && loaderQueued && (transferMode(marker.node) === SAME_RUN || missing(target));
    if (wantsRelay && !producerQueued && (!supportedSource || !isActive(source) || !compileSource)) {
      const name = target.node.title || target.node.type;
      throw new Error(`${name} needs a source image for this run. Choose an available Image SourceX, or select Last output and load an image.`);
    }
    if (wantsRelay && !producerQueued && !Object.hasOwn(prompt, source.executionId)) {
      const sourcePrompt = await compileSource(source.executionId);
      for (const [id, entry] of Object.entries(sourcePrompt)) prompt[id] ??= entry;
    }
    if (!wantsRelay && !producerQueued && !deferred) continue;
    if (destinations.has(target.executionId)) throw new Error("Only one Image TargetX may write to a loader in a queued run.");
    destinations.add(target.executionId);
    const transfer = { id: marker.executionId, source_marker: sourceMarker.executionId, source: source.executionId,
      source_type: source.node.type, target: target.executionId, target_type: target.node.type };
    if (deferred) placeholders.push(transfer);
    if (wantsRelay) relays.push({ ...transfer, same_run: true, mode: SAME_RUN });
    else if (producerQueued) lastOutputs.push({ ...transfer, mode: LAST_OUTPUT });
  }
  return { relays, lastOutputs, placeholders };
}

// Observation metadata never adds nodes, links, or executable outputs.
export function captureObservers(prompt, records, { selective = false } = {}) {
  return records.filter((record) => record.node.type === SOURCE && isActive(record)).flatMap((marker) => {
    const selection = marker.node.properties?.[SELECT];
    const source = records.find((record) => record.executionId === selection?.executionId && record.node.type === selection?.type);
    if (!source || !SOURCES.has(source.node.type) || !Object.hasOwn(prompt, source.executionId)) return [];
    if (!selective && !isActive(source)) return [];
    return [{ marker: marker.executionId, source: source.executionId, source_type: source.node.type }];
  });
}

export function upstream(prompt, id, result = new Set()) {
  if (result.has(id) || !prompt[id]) return result;
  result.add(id);
  for (const value of Object.values(prompt[id].inputs ?? {})) {
    if (Array.isArray(value) && value.length === 2 && Number.isInteger(value[1])) upstream(prompt, String(value[0]), result);
  }
  return result;
}

export function assertAcyclic(prompt, edges) {
  const dependencies = new Map(Object.keys(prompt).map((id) => [id, []]));
  for (const [id, node] of Object.entries(prompt)) {
    for (const value of Object.values(node.inputs ?? {})) {
      if (Array.isArray(value) && value.length === 2 && Number.isInteger(value[1])) dependencies.get(id).push(String(value[0]));
    }
  }
  for (const [source, target] of edges) dependencies.get(target)?.push(source);
  const visiting = new Set(), visited = new Set();
  function visit(id) {
    if (visiting.has(id)) {
      const path = [...visiting];
      const cycle = [...path.slice(path.indexOf(id)), id].map(node => `#${node}`).join(" → ");
      throw new Error(`Image TargetX / StopX ordering contains a cycle (${cycle}). Check the selected source and stop point, or select a valid image first.`);
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const parent of dependencies.get(id) ?? []) visit(parent);
    visiting.delete(id); visited.add(id);
  }
  for (const id of dependencies.keys()) visit(id);
}

// Entries contain instance-qualified identities, so reused subgraphs stay distinct.
export function buildControls(prompt, records, { selective = false, workflow, nonce, outputIds = [], relays = [], placeholders = [] } = {}) {
  const reachable = new Set(outputIds.flatMap((id) => [...upstream(prompt, id)]));
  const stops = activeStops(records, reachable, selective);
  const transfers = relays;
  const edges = transfers.flatMap((t) => [
    ...(t.same_run ? [[t.source, t.target]] : []),
    ...stops.filter((id) => id !== t.source).map((id) => [t.source, id]),
  ]);
  assertAcyclic(prompt, edges);
  // A source-less bridge validates the loader's sockets without creating any
  // pixels. StopX inhibits it and the bridge refuses to load without a real copy.
  for (const t of [...transfers.filter((t) => t.same_run), ...placeholders]) {
    const original = prompt[t.target];
    prompt[t.target] = { class_type: t.target_type === "WorkflowX_LoadImageXAdv" ? "WorkflowX_ImageTransferLoaderAdv" : "WorkflowX_ImageTransferLoader",
      inputs: { transfer: t.id, ...(t.same_run ? { source_node: t.source } : {}), settings: JSON.stringify(original), nonce }, _meta: original._meta };
  }
  if (!stops.length && !transfers.length) return null;
  let id = "workflowx_controls";
  while (prompt[id]) id += "_";
  prompt[id] = { class_type: CONTROL, inputs: { config: JSON.stringify({ workflow, nonce, stops: [...new Set(stops)], transfers }) } };
  return id;
}
