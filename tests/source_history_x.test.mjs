import assert from "node:assert/strict";
import test from "node:test";
import { HISTORY_ROUTE, historyContext, createHistoryNavigator, createHistoryRequest } from "../web/js/workflowx_source_history.mjs";
import { SOURCE, TARGET, SELECT, buildControls, captureObservers } from "../web/js/workflowx_run_controls_state.mjs";

function fixture(mode = 0) {
  const rec = (id, type, properties = {}, mode = 0) => ({ executionId: id, node: { type, properties, mode }, ancestors: [] });
  const pick = (executionId, type) => ({ executionId, type });
  const marker = rec("source", SOURCE, { [SELECT]: pick("producer", "LoadImage") });
  const records = [marker, rec("producer", "LoadImage"), rec("loader", "WorkflowX_LoadImageXAdv", {}, mode),
    rec("target", TARGET, { workflowx_source: pick("source", SOURCE), [SELECT]: pick("loader", "WorkflowX_LoadImageXAdv") })];
  return { marker, records, context: () => historyContext("workflow", marker, records) };
}

for (const mode of [0, 2, 4]) test(`history includes destination mode ${mode} without modifying it`, () => {
  const f = fixture(mode), before = structuredClone(f.records);
  assert.equal(f.context().targets[0].target, "loader");
  assert.deepEqual(f.records, before);
});

test("a shared SourceX also forwards to targets bound to its other instance", () => {
  const f = fixture(4);
  f.records.push({ ...f.marker, executionId: "wrapper:source" });
  f.records.at(-2).node.properties.workflowx_source.executionId = "wrapper:source";
  assert.equal(f.context().targets[0].source_marker, "wrapper:source");
});

test("SourceX captures without TargetX and never creates a synthetic data dependency", () => {
  const { records } = fixture(); records.pop();
  const prompt = { producer: { class_type: "LoadImage", inputs: { image: "one.png" } },
    output: { class_type: "PreviewImage", inputs: { images: ["producer", 0] } } };
  const original = structuredClone(prompt);
  assert.equal(buildControls(prompt, records, { outputIds: ["output"] }), null);
  assert.equal(captureObservers(prompt, records)[0].marker, "source");
  assert.deepEqual(prompt, original);
});

test("navigation selects older/newer captures and refresh handles server reset", async () => {
  const f = fixture(4), received = [], renders = [], requests = [];
  let snapshot = { session: "server-a", captures: ["old", "new"], selected: "new", index: 2, count: 2 };
  const navigator = createHistoryNavigator({ context: f.context, render: (s) => renders.push(s), receive: (r) => received.push(r),
    fetchApi: async (url, options) => {
      if (options) {
        const request = JSON.parse(options.body); requests.push(request);
        snapshot = { ...snapshot, selected: request.capture, index: snapshot.captures.indexOf(request.capture) + 1 };
        return { ok: true, json: async () => ({ history: snapshot, transfers: [{ target: "loader" }] }) };
      }
      return { ok: true, json: async () => snapshot };
    } });
  await navigator.refresh(); await navigator.move(-1);
  assert.equal(requests[0].capture, "old");
  assert.equal(requests[0].targets[0].target, "loader");
  assert.equal(received.length, 1);
  await navigator.move(-1); assert.equal(requests.length, 1);
  await navigator.move(1); assert.equal(requests[1].capture, "new");
  snapshot = { session: "server-b", captures: [], selected: null, index: 0, count: 0 };
  await navigator.refresh(); await navigator.move(-1);
  assert.equal(requests.length, 2);
  assert.equal(renders.at(-1).state.count, 0);
});

test("navigation skips a matching capture in the loader, but copies after a manual image change", async () => {
  const f = fixture(4), requests = [];
  const loader = f.records[2].node;
  loader.properties.workflowx_transfer_capture = { id: "old", session: "server", image: "fixture/old.png [temp]" };
  loader.widgets = [{ name: "image", value: "fixture/old.png [temp]" }];
  let state = { session: "server", captures: ["old", "new"], selected: "new", index: 2, count: 2 };
  const navigator = createHistoryNavigator({ context: f.context, render() {}, receive() {}, fetchApi: async (_route, options) => {
    if (!options) return { ok: true, json: async () => state };
    const body = JSON.parse(options.body);
    requests.push(body);
    state = { ...state, selected: body.capture, index: state.captures.indexOf(body.capture) + 1 };
    return { ok: true, json: async () => ({ history: state, transfers: [] }) };
  } });
  await navigator.refresh(); await navigator.move(-1);
  assert.deepEqual(requests[0].targets, []);
  await navigator.move(1);
  loader.widgets[0].value = "manual.png";
  await navigator.move(-1);
  assert.equal(requests[2].targets[0].target, "loader");
  assert.equal(loader.mode, 4);
});

test("changing source while navigation is pending cannot update the new selection", async () => {
  const f = fixture(), received = [];
  let complete;
  const navigator = createHistoryNavigator({ context: f.context, render() {}, receive: (r) => received.push(r),
    fetchApi: async (_url, options) => options ? new Promise((resolve) => { complete = resolve; }) :
      { ok: true, json: async () => ({ session: "a", captures: ["old", "new"], selected: "new", index: 2, count: 2 }) } });
  await navigator.refresh();
  const moving = navigator.move(-1);
  f.marker.node.properties[SELECT] = { executionId: "missing", type: "LoadImage" };
  complete({ ok: true, json: async () => ({ history: { session: "a" }, transfers: [{}] }) });
  await moving;
  assert.deepEqual(received, []);
});

test("a delayed navigation response cannot replace a newer capture notification", async () => {
  const f = fixture(), rendered = [];
  let complete;
  const old = { session: "a", captures: ["one", "two"], selected: "two", index: 2, count: 2 };
  const navigator = createHistoryNavigator({ context: f.context, render: (v) => rendered.push(v), receive() {},
    fetchApi: async (_url, options) => options ? new Promise((resolve) => { complete = resolve; }) :
      { ok: true, json: async () => old } });
  await navigator.refresh();
  const moving = navigator.move(-1);
  navigator.accept(f.context().key, { session: "a", captures: ["one", "two", "three"], selected: "three", index: 3, count: 3 });
  complete({ ok: true, json: async () => ({ history: { ...old, selected: "one", index: 1 }, transfers: [] }) });
  await moving;
  assert.equal(rendered.at(-1).state.selected, "three");
});

test("copy failure preserves the selected capture and leaves a visible error", async () => {
  const f = fixture(), rendered = [];
  const navigator = createHistoryNavigator({ context: f.context, render: (v) => rendered.push(v), receive() { assert.fail("failed copy"); },
    fetchApi: async (_url, options) => options ? { ok: false, json: async () => ({ error: "copy failed" }) } :
      { ok: true, json: async () => ({ session: "a", captures: ["one", "two"], selected: "two", index: 2, count: 2 }) } });
  await navigator.refresh(); await navigator.move(-1);
  assert.equal(rendered.at(-1).message, "copy failed");
  assert.equal(rendered.at(-1).state.selected, "two");
});

for (const status of [404, 405]) test(`history routing falls back once after ${status}, preserving the proxy base and POST body`, async () => {
  const requests = [], options = { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"capture":"one"}' };
  const request = createHistoryRequest({ baseURL: "http://localhost/comfy/", apiURL: (route) => "/comfy/api" + route,
    fetchApi: async (route, value) => { requests.push([route, value]); return { status }; },
    legacyFetch: async (url, value) => { requests.push([url, value]); return { status: 200 }; } });
  assert.equal((await request(HISTORY_ROUTE + "/history", options)).status, 200);
  assert.equal(requests.length, 2);
  assert.equal(requests[1][0], "http://localhost/comfy" + HISTORY_ROUTE + "/history");
  assert.equal(requests[1][1].body, options.body);
});

test("successful copies and application/authentication errors are never repeated", async () => {
  for (const status of [200, 400, 401, 403, 409, 500]) {
    const request = createHistoryRequest({ baseURL: "http://localhost/", apiURL: (route) => "/api" + route,
      fetchApi: async () => ({ status }), legacyFetch() { assert.fail("Unexpected repeated request"); } });
    assert.equal((await request(HISTORY_ROUTE + "/history", { method: "POST" })).status, status);
  }
});

test("both navigation directions use the canonical route on older running backends", async () => {
  const f = fixture(4), copied = [], rendered = [];
  let state = { session: "existing-session", captures: ["old", "new"], selected: "new", index: 2, count: 2 };
  const fetchApi = createHistoryRequest({ baseURL: "http://localhost/", apiURL: (route) => "/api" + route,
    fetchApi: async (_route, options) => ({ status: options ? 405 : 404 }),
    legacyFetch: async (_url, options) => {
      if (!options) return { ok: true, status: 200, json: async () => state };
      const body = JSON.parse(options.body);
      copied.push(body.capture);
      state = { ...state, selected: body.capture, index: state.captures.indexOf(body.capture) + 1 };
      return { ok: true, status: 200, json: async () => ({ history: state, transfers: [] }) };
    } });
  const navigator = createHistoryNavigator({ context: f.context, fetchApi, receive() {}, render: (v) => rendered.push(v) });
  await navigator.refresh();
  await navigator.move(-1); await navigator.move(-1);
  await navigator.move(1); await navigator.move(1);
  assert.deepEqual(copied, ["old", "new"]);
  assert.equal(rendered.at(-1).state.session, "existing-session");
  assert.equal(f.records[2].node.mode, 4);
});
