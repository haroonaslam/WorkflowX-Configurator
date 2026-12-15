import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { buildGraphInventory } from "./key_config_graph.mjs";
import { outputLabel, SEGMENT_QUEUE_FLAG, segmentPrompt } from "./segment_run_x_state.mjs";
// ComfyUI sends no-store for .js but browsers can reuse older .mjs files.
// Bump the planner revision when the queue contract changes.
import { STOP, SOURCE, TARGET, SELECT, SOURCES, LOADERS, CAPTURE_METADATA, LAST_OUTPUT, SAME_RUN,
  buildControls, captureObservers, planTargetTransfers, transferMode } from "./workflowx_run_controls_state.mjs?v=stopx-bootstrap-2";
import { HISTORY_ROUTE, historyContext, createHistoryNavigator, createHistoryRequest } from "./workflowx_source_history.mjs";

const root = () => app.rootGraph ?? app.graph;
const records = () => buildGraphInventory(root()).instances;
const identity = (r) => ({ executionId: r.executionId, type: r.node.type });
let rgthree;
const applied = new Set();
const fetchHistory = createHistoryRequest({
  fetchApi: (...args) => api.fetchApi(...args), apiURL: (route) => api.apiURL(route), baseURL: location.href,
  legacyFetch: (url, options = {}) => {
    const headers = new Headers(options.headers);
    if (api.user) headers.set("Comfy-User", api.user);
    return fetch(url, { ...options, headers, credentials: "same-origin", cache: "no-store" });
  },
});
let serverSession = null;
function setSession(value) {
  if (value && serverSession !== value) { serverSession = value; applied.clear(); }
}
async function refreshSession() {
  const response = await fetchHistory(`${HISTORY_ROUTE}/session`);
  if (response.ok) setSession((await response.json()).session);
}

async function checkImages(images) {
  const valid = new Set();
  for (let start = 0; start < images.length; start += 128) {
    const response = await fetchHistory(`${HISTORY_ROUTE}/image-status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ images: images.slice(start, start + 128) }),
    });
    if (response.status === 404 || response.status === 405) {
      throw new Error("Restart ComfyUI to enable automatic Image TargetX.");
    }
    if (!response.ok) throw new Error("Could not check Image TargetX loader images. Try queueing again.");
    for (const image of (await response.json()).valid) valid.add(image);
  }
  return valid;
}

function picker(node, panel, label, property, filter) {
  const caption = document.createElement("label");
  caption.textContent = label;
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  caption.append(select); panel.append(caption);
  select.addEventListener("change", () => {
    const selected = records().find((r) => r.executionId === select.value);
    root().beforeChange?.();
    node.properties[property] = selected ? identity(selected) : null;
    root().afterChange?.();
    node._workflowxHistoryNavigator?.refresh();
  });
  let signature;
  return () => {
    const entries = records().filter(filter);
    const next = JSON.stringify([entries.map((r) => [r.executionId, outputLabel(r)]), node.properties[property]]);
    if (signature === next) return;
    signature = next;
    const current = node.properties[property];
    const selected = entries.find((r) => r.executionId === current?.executionId && r.node.type === current?.type);
    select.replaceChildren(new Option(current && !selected ? "Selection missing…" : "Choose a node…", ""),
      ...entries.map((r) => new Option(outputLabel(r), r.executionId)));
    select.value = selected?.executionId ?? "";
  };
}

function attach(node) {
  const panel = document.createElement("div");
  panel.className = "workflowx-run-control-panel";
  for (const event of ["pointerdown", "pointerup", "click", "wheel", "keydown"]) panel.addEventListener(event, (e) => e.stopPropagation());
  const refresh = [];
  if (node.type === TARGET) refresh.push(picker(node, panel, "Image SourceX", "workflowx_source", (r) => r.node.type === SOURCE));
  refresh.push(picker(node, panel, node.type === STOP ? "Stop after" : node.type === SOURCE ? "Image from" : "Copy to", SELECT,
    (r) => node.type === STOP ? !r.node.isVirtualNode && !["WorkflowX_RunControls", "WorkflowX_ImageTransferLoader", "WorkflowX_ImageTransferLoaderAdv"].includes(r.node.type)
      : (node.type === SOURCE ? SOURCES : LOADERS).has(r.node.type)));
  if (node.type === TARGET) {
    const mode = document.createElement("select");
    mode.setAttribute("aria-label", "Transfer timing");
    mode.append(new Option("Last output", LAST_OUTPUT), new Option("Use in this run", SAME_RUN));
    mode.title = "Last output reuses a valid image. If it’s missing, stages beyond StopX wait for their source to run. Use in this run always requests a fresh image.";
    mode.addEventListener("change", () => {
      root().beforeChange?.();
      node.properties.workflowx_transfer_mode = mode.value;
      root().afterChange?.();
    });
    panel.append(mode);
    refresh.push(() => { mode.value = transferMode(node); });
  }
  const status = document.createElement("small");
  status.textContent = node.type === STOP ? "Normal runs only" : "First image · preserves loader mode";
  node._workflowxRunControlStatus = status;
  panel.append(status);
  if (node.type === SOURCE) {
    const navigation = document.createElement("div");
    navigation.className = "workflowx-source-navigation";
    const previous = document.createElement("button"), next = document.createElement("button"), count = document.createElement("span");
    previous.textContent = "Previous"; next.textContent = "Next";
    previous.type = next.type = "button";
    previous.setAttribute("aria-label", "Previous captured image"); next.setAttribute("aria-label", "Next captured image");
    count.setAttribute("aria-live", "polite");
    navigation.append(previous, count, next); panel.append(navigation);
    const navigator = createHistoryNavigator({ fetchApi: fetchHistory, receive, sessionChanged: setSession,
      context: () => {
        const inventory = records();
        const marker = inventory.find((r) => r.node === node);
        return marker ? historyContext(root()?.id ?? root()?.uuid, marker, inventory) : null;
      },
      render: ({ state, busy, message }) => {
        count.textContent = `${state?.index ?? 0}/${state?.count ?? 0}`;
        previous.disabled = busy || !state || state.index <= 1;
        next.disabled = busy || !state || state.index >= state.count;
        status.textContent = message || (state?.count ? "Session captures · first image per run" : "No captures this ComfyUI session");
      },
    });
    previous.addEventListener("click", () => navigator.move(-1)); next.addEventListener("click", () => navigator.move(1));
    node._workflowxHistoryNavigator = navigator;
    let refreshedAt = 0;
    refresh.push(() => {
      if (Date.now() - refreshedAt > 1500) { refreshedAt = Date.now(); navigator.refresh(); }
    });
    navigator.refresh();
  }
  const height = node.type === TARGET ? 155 : node.type === SOURCE ? 105 : 65;
  node.addDOMWidget("workflowx_run_control", "custom", panel, {
    serialize: false, hideOnZoom: false, margin: 8, getMinHeight: () => height,
  });
  return () => refresh.forEach((fn) => fn());
}

function receive(record) {
  if (serverSession && record.session !== serverSession) return;
  const key = `${record.prompt_id}:${record.id}`;
  if (applied.has(key) || record.workflow !== (root()?.id ?? root()?.uuid)) return;
  const inventory = records();
  const marker = inventory.find((r) => r.executionId === record.id && r.node.type === TARGET)?.node;
  if (record.mode || record.prompt_id?.startsWith("history-")) {
    const source = inventory.find((r) => r.executionId === record.source_marker && r.node.type === SOURCE)?.node;
    if (source?.properties[SELECT]?.executionId !== record.source || source.properties[SELECT]?.type !== record.source_type ||
      marker?.properties[SELECT]?.executionId !== record.target || marker.properties[SELECT]?.type !== record.target_type ||
      marker.properties.workflowx_source?.executionId !== record.source_marker) return;
  }
  const target = inventory.find((r) => r.executionId === record.target && r.node.type === record.target_type)?.node;
  if (!target) return;
  if (record.completed_at && target.properties.workflowx_transfer_received_session === record.session &&
    Number(target.properties.workflowx_transfer_received_at ?? 0) >= record.completed_at) return;
  // No mode check: a muted/bypassed loader is still a valid image mailbox.
  if (target.workflowxReceiveImage) target.workflowxReceiveImage(record.image);
  else {
    const widget = target.widgets?.find((w) => w.name === "image");
    if (!widget) return;
    const selected = `${record.image.subfolder}/${record.image.name} [temp]`;
    if (Array.isArray(widget.options?.values) && !widget.options.values.includes(selected)) widget.options.values.push(selected);
    widget.value = selected;
    widget.callback?.(selected);
    const image = new Image();
    image.onload = () => { target.imgs = [image]; target.setDirtyCanvas?.(true, true); };
    image.src = api.apiURL(`/view?filename=${encodeURIComponent(record.image.name)}&subfolder=${encodeURIComponent(record.image.subfolder)}&type=temp`);
  }
  applied.add(key);
  if (record.completed_at) target.properties.workflowx_transfer_received_at = record.completed_at;
  if (record.session) target.properties.workflowx_transfer_received_session = record.session;
  target.properties.workflowx_transfer_capture = record.capture_id ? {
    id: record.capture_id, session: record.session,
    image: `${record.image.subfolder}/${record.image.name} [temp]`,
  } : null;
  target.setDirtyCanvas?.(true, true);
  root().change?.();
  if (marker?._workflowxRunControlStatus) marker._workflowxRunControlStatus.textContent = "Image copied · loader mode preserved";
}

async function recoverHistory(promptId) {
  if (!serverSession) return;
  const response = await api.fetchApi(promptId ? `/history/${encodeURIComponent(promptId)}` : "/history?max_items=30");
  if (!response.ok) return;
  for (const history of Object.values(await response.json())) {
    for (const output of Object.values(history.outputs ?? {})) {
      for (const record of output.workflowx_transfers ?? []) receive(record);
    }
  }
}

app.registerExtension({
  name: "WorkflowX.RunControls",
  registerCustomNodes() {
    const style = document.createElement("style");
    style.textContent = `.workflowx-run-control-panel { box-sizing:border-box; contain:size; height:100%; overflow:auto; padding:4px; color:var(--input-text,#ddd); font:12px sans-serif; }
      .workflowx-run-control-panel label { display:block; margin-bottom:5px; }
      .workflowx-run-control-panel select { display:block; box-sizing:border-box; width:100%; min-width:0; padding:4px; color:inherit; background:var(--comfy-input-bg,#272727); border:1px solid var(--border-color,#666); border-radius:4px; }
      .workflowx-run-control-panel small { display:block; margin-top:4px; opacity:.7; }`;
    style.textContent += `.workflowx-source-navigation { display:flex; align-items:center; gap:6px; margin-top:6px; }
      .workflowx-source-navigation span { flex:1; text-align:center; white-space:nowrap; }
      .workflowx-source-navigation button { flex:none; padding:4px 6px; color:inherit; background:var(--comfy-input-bg,#272727); border:1px solid var(--border-color,#666); border-radius:4px; cursor:pointer; }
      .workflowx-source-navigation button:disabled { opacity:.4; cursor:default; }`;
    document.head.append(style);
    for (const type of [STOP, SOURCE, TARGET]) {
      class Controller extends globalThis.LGraphNode {
        static title = type;
        isVirtualNode = true;
        constructor(title = type) {
          super(title);
          this.resizable = true;
          this.setSize([260, type === TARGET ? 175 : type === SOURCE ? 125 : 85]);
        }
        onConfigure() {
          if (type !== TARGET) return;
          this.properties.workflowx_transfer_mode = transferMode(this);
          delete this.properties.workflowx_transfer_auto_switch;
        }
        onAdded() {
          if (this.refreshControls) this._workflowxHistoryNavigator?.resume();
          else this.refreshControls = attach(this);
          this.refreshControls();
          this.controlsTimer = setInterval(this.refreshControls, 400);
        }
        onRemoved() { clearInterval(this.controlsTimer); this._workflowxHistoryNavigator?.dispose(); }
      }
      globalThis.LiteGraph.registerNodeType(type, Controller);
      Controller.category = "WorkflowX";
    }
  },
  async setup() {
    await refreshSession().catch(console.warn);
    // rgthree's output filter runs before the final /prompt request. Read its
    // explicit queue intent rather than guessing from an upstream closure.
    try { ({ rgthree } = await import("/extensions/rgthree-comfy/rgthree.js")); } catch { /* optional extension */ }
    const fetch = api.fetchApi;
    api.fetchApi = async function (route, options, ...args) {
      if (route !== "/prompt" || options?.method !== "POST" || !options.body) return fetch.call(this, route, options, ...args);
      const body = JSON.parse(options.body);
      const workflow = body.extra_data?.extra_pnginfo?.workflow;
      const captureOnly = workflow?.[SEGMENT_QUEUE_FLAG] === true;
      if (captureOnly) delete workflow[SEGMENT_QUEUE_FLAG];
      const send = () => fetch.call(this, route, { ...options, body: JSON.stringify(body) }, ...args);
      const inventory = records();
      if (!inventory.some((r) => [STOP, SOURCE, TARGET].includes(r.node.type))) return send();
      const graph = root();
      if (workflow && workflow.id !== (graph.id ?? graph.uuid)) return send();
      const selective = captureOnly || !!body.partial_execution_targets?.length || !!rgthree?.queueNodeIds?.length;
      const outputIds = body.partial_execution_targets?.length ? body.partial_execution_targets.map(String) : inventory.filter((r) => body.prompt[r.executionId] &&
        (r.node.constructor.nodeData?.output_node || r.node.constructor.output_node)).map((r) => r.executionId);
      const { relays, lastOutputs, placeholders } = await planTargetTransfers(body.prompt, inventory, { selective, outputIds, checkImages,
        compileSource: app.workflowxCompileSegment && (async (id) => {
          const { result } = await app.workflowxCompileSegment(graph, id);
          return segmentPrompt(result.output, id);
        }),
      });
      if (root() !== graph) throw new Error("Workflow changed while preparing Image TargetX. Queue again.");
      const workflowId = graph.id ?? graph.uuid;
      buildControls(body.prompt, inventory, { selective, outputIds, relays, placeholders, workflow: workflowId, nonce: crypto.randomUUID() });
      // Relay helpers carry execution metadata. Only real outputs should be
      // eligible to make ComfyUI accept this queue.
      if (relays.length && !body.partial_execution_targets?.length) body.partial_execution_targets = outputIds;
      const captures = captureObservers(body.prompt, inventory, { selective });
      if (captures.length || lastOutputs.length) {
        body.extra_data ??= {};
        body.extra_data[CAPTURE_METADATA] = { workflow: workflowId, captures, last_outputs: lastOutputs };
      }
      return send();
    };
    api.addEventListener("workflowx_image_transfer", ({ detail }) => receive(detail));
    api.addEventListener("workflowx_source_history", ({ detail }) => {
      if (detail.workflow !== (root()?.id ?? root()?.uuid)) return;
      for (const { node, executionId } of records()) {
        if (node.type === SOURCE && executionId === detail.marker) node._workflowxHistoryNavigator?.accept(
          { workflow: detail.workflow, marker: detail.marker, source: detail.source, source_type: detail.source_type }, detail.history);
      }
    });
    api.addEventListener("workflowx_stopped", ({ detail }) => {
      if (detail.workflow !== (root()?.id ?? root()?.uuid)) return;
      for (const { node } of records()) {
        if (node.type === STOP && node.properties[SELECT]?.executionId === detail.node && node._workflowxRunControlStatus) {
          node._workflowxRunControlStatus.textContent = "Stopped after selected node";
        }
      }
    });
    api.addEventListener("execution_success", ({ detail }) => recoverHistory(detail.prompt_id).catch(console.warn));
    api.addEventListener("reconnected", async () => { await refreshSession().catch(console.warn); recoverHistory().catch(console.warn); });
  },
  async afterConfigureGraph() { await refreshSession().catch(console.warn); recoverHistory().catch(console.warn); },
});
