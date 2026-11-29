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
  const relays = [], lastOutputs = [];
  const destinations = new Set();
  for (const { marker, sourceMarker, source, target } of pairs) {
    const loader = prompt[target.executionId];
    const image = loader?.inputs?.image;
    const supportedSource = SOURCES.has(source?.node.type);
    const producerQueued = supportedSource && reachable.has(source.executionId) &&
      (selective || isActive(source));
    const loaderQueued = reachable.has(target.executionId) && loader?.class_type === target.node.type;
    // Linked images are validated by ComfyUI as part of the selected graph.
    const wantsRelay = loaderQueued && (transferMode(marker.node) === SAME_RUN ||
      (!Array.isArray(image) && !validPaths.has(image)));
    if (wantsRelay && !producerQueued && (!supportedSource || !isActive(source) || !compileSource)) {
      const name = target.node.title || target.node.type;
      throw new Error(`${name} needs a source image for this run. Choose an available Image SourceX, or select Last output and load an image.`);
    }
    if (wantsRelay && !producerQueued && !Object.hasOwn(prompt, source.executionId)) {
      const sourcePrompt = await compileSource(source.executionId);
      for (const [id, entry] of Object.entries(sourcePrompt)) prompt[id] ??= entry;
    }
    if (!wantsRelay && !producerQueued) continue;
    if (destinations.has(target.executionId)) throw new Error("Only one Image TargetX may write to a loader in a queued run.");
    destinations.add(target.executionId);
    const transfer = { id: marker.executionId, source_marker: sourceMarker.executionId, source: source.executionId,
      source_type: source.node.type, target: target.executionId, target_type: target.node.type };
    if (wantsRelay) relays.push({ ...transfer, same_run: true, mode: SAME_RUN });
    else lastOutputs.push({ ...transfer, mode: LAST_OUTPUT });
  }
  return { relays, lastOutputs };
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
    if (visiting.has(id)) throw new Error("Image TargetX / StopX ordering contains a cycle. Run the source stage separately or select a valid image first.");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const parent of dependencies.get(id) ?? []) visit(parent);
    visiting.delete(id); visited.add(id);
  }
  for (const id of dependencies.keys()) visit(id);
}

// Entries contain instance-qualified identities, so reused subgraphs stay distinct.
export function buildControls(prompt, records, { selective = false, workflow, nonce, outputIds = [], relays = [] } = {}) {
  const find = (selection) => records.find((record) => record.executionId === selection?.executionId && record.node.type === selection?.type);
  const active = isActive;
  const reachable = new Set(outputIds.flatMap((id) => [...upstream(prompt, id)]));
  const stops = selective ? [] : records.filter((r) => r.node.type === STOP && active(r))
    .map((r) => find(r.node.properties?.[SELECT])).filter((r) => active(r) && reachable.has(r.executionId)).map((r) => r.executionId);
  const transfers = relays;
  const edges = transfers.flatMap((t) => [
    ...(t.same_run ? [[t.source, t.target]] : []),
    ...stops.filter((id) => id !== t.source).map((id) => [t.source, id]),
  ]);
  assertAcyclic(prompt, edges);
  for (const t of transfers.filter((t) => t.same_run)) {
    const original = prompt[t.target];
    prompt[t.target] = { class_type: t.target_type === "WorkflowX_LoadImageXAdv" ? "WorkflowX_ImageTransferLoaderAdv" : "WorkflowX_ImageTransferLoader",
      inputs: { transfer: t.id, source_node: t.source, settings: JSON.stringify(original), nonce }, _meta: original._meta };
  }
  if (!stops.length && !transfers.length) return null;
  let id = "workflowx_controls";
  while (prompt[id]) id += "_";
  prompt[id] = { class_type: CONTROL, inputs: { config: JSON.stringify({ workflow, nonce, stops: [...new Set(stops)], transfers }) } };
  return id;
}
