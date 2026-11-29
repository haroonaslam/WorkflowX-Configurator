import { SOURCE, TARGET, SELECT, SOURCES, LOADERS } from "./workflowx_run_controls_state.mjs";

export const HISTORY_ROUTE = "/workflowx_configurator/run_controls";

export function createHistoryRequest({ fetchApi, apiURL, legacyFetch, baseURL }) {
  return async (route, options) => {
    const response = await fetchApi(route, options);
    if (response.status !== 404 && response.status !== 405) return response;
    const url = new URL(apiURL(route), baseURL);
    const canonical = url.pathname.replace(/\/api(?=\/workflowx_configurator\/run_controls(?:\/|$))/, "");
    if (url.origin !== new URL(baseURL).origin || canonical === url.pathname) return response;
    // Older running backends registered only the canonical route. A rejected
    // 404/405 request made no copy, so this fallback does not repeat a transfer.
    url.pathname = canonical;
    return legacyFetch(url.href, options);
  };
}

export function historyContext(workflow, marker, records) {
  const selection = marker.node.properties?.[SELECT];
  const producer = records.find((r) => r.executionId === selection?.executionId && r.node.type === selection?.type);
  if (marker.node.type !== SOURCE || !producer || !SOURCES.has(producer.node.type)) return null;
  const markerIds = new Set(records.filter((r) => r.node === marker.node).map((r) => r.executionId));
  const targets = records.filter((r) => r.node.type === TARGET && ![2, 4].includes(r.node.mode)
    && !(r.ancestors ?? []).some(({ node }) => [2, 4].includes(node.mode))
    && markerIds.has(r.node.properties?.workflowx_source?.executionId)
    && r.node.properties?.workflowx_source?.type === SOURCE).flatMap((r) => {
      const selected = r.node.properties?.[SELECT];
      const target = records.find((entry) => entry.executionId === selected?.executionId && entry.node.type === selected?.type);
      const capture = target?.node.properties?.workflowx_transfer_capture;
      const currentImage = target?.node.widgets?.find((widget) => widget.name === "image")?.value;
      // Destination node modes deliberately do not participate in eligibility.
      return target && LOADERS.has(target.node.type)
        ? [{ id: r.executionId, target: target.executionId, target_type: target.node.type,
          source_marker: r.node.properties.workflowx_source.executionId,
          selectedCapture: capture?.image === currentImage ? capture : undefined }] : [];
    });
  return { key: { workflow, marker: marker.executionId, source: producer.executionId, source_type: producer.node.type }, targets };
}

export function createHistoryNavigator({ fetchApi, context, render, receive, sessionChanged = () => {} }) {
  let signature, state = null, busy = false, fetching = false, revision = 0, disposed = false;
  const signatureOf = (ctx) => JSON.stringify(ctx?.key ?? null);
  function sync() {
    const ctx = context();
    const next = signatureOf(ctx);
    if (next !== signature) { signature = next; state = null; revision++; }
    return ctx;
  }
  const update = (message = "") => { if (!disposed) render({ state, busy, message }); };
  function accept(ctx, value) {
    if (disposed || signatureOf(context()) !== signatureOf(ctx)) return false;
    if (state?.session === value.session && Number(state.updated_at ?? 0) > Number(value.updated_at ?? 0)) return false;
    signature = signatureOf(ctx); state = value; revision++;
    sessionChanged(value.session); update();
    return true;
  }
  return {
    async refresh() {
      const ctx = sync();
      if (!ctx) { update("Choose an image source"); return; }
      update();
      if (fetching || busy || disposed) return;
      fetching = true;
      const version = revision;
      try {
        const response = await fetchApi(`${HISTORY_ROUTE}/history?key=${encodeURIComponent(JSON.stringify(ctx.key))}`);
        if (!response.ok) throw new Error(response.status === 404 ? "Restart ComfyUI to enable history" : "History unavailable");
        const data = await response.json();
        if (version === revision) accept(ctx, data);
      } catch (error) {
        if (!disposed && signatureOf(context()) === signatureOf(ctx) && version === revision) update(error.message);
      } finally { fetching = false; }
    },
    accept(key, value) {
      const ctx = sync();
      if (signatureOf(ctx) === JSON.stringify(key)) accept(ctx, value);
    },
    async move(direction) {
      const ctx = sync();
      if (disposed || busy || !ctx || !state) return;
      const index = state.captures.indexOf(state.selected) + direction;
      if (index < 0 || index >= state.captures.length) return;
      const session = state.session;
      const capture = state.captures[index];
      const targets = ctx.targets.flatMap(({ selectedCapture, ...target }) =>
        selectedCapture?.session === session && selectedCapture.id === capture ? [] : [target]);
      let message = "";
      busy = true; revision++; update();
      const version = revision;
      try {
        const response = await fetchApi(`${HISTORY_ROUTE}/history`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: ctx.key, targets, capture, session }) });
        if (response.status === 404 || response.status === 405) throw new Error("History navigation unavailable. Refresh the browser; restart ComfyUI if it persists.");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load this capture");
        if (disposed || signatureOf(context()) !== signatureOf(ctx)) return;
        // A websocket update may already contain a newer capture than this
        // response. Its timestamp/session checks still govern loader updates.
        if (version === revision) accept(ctx, result.history);
        if (state?.session === result.history.session) for (const transfer of result.transfers) receive(transfer);
      } catch (error) {
        if (!disposed && signatureOf(context()) === signatureOf(ctx)) message = error.message;
      } finally { busy = false; update(message); }
    },
    dispose() { disposed = true; revision++; },
    resume() { disposed = false; signature = undefined; state = null; revision++; },
  };
}
