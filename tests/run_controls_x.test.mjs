import assert from "node:assert/strict";
import test from "node:test";
import { STOP, SOURCE, TARGET, SELECT, buildControls, captureObservers, planTargetTransfers } from "../web/js/workflowx_run_controls_state.mjs";

function fixture(mode = 0, image = "keep.png") {
  const record = (executionId, type, properties = {}, mode = 0) => ({ executionId, node: { type, mode, properties }, ancestors: [] });
  const selection = (executionId, type) => ({ executionId, type });
  const records = [record("1", "PreviewImage"), record("2", "LoadImage", {}, mode),
    record("3", "ImageInvert"), record("s", SOURCE, { [SELECT]: selection("1", "PreviewImage") }),
    record("t", TARGET, { [SELECT]: selection("2", "LoadImage"), workflowx_source: selection("s", SOURCE) }),
    record("stop", STOP, { [SELECT]: selection("3", "ImageInvert") })];
  const prompt = {
    1: { class_type: "PreviewImage", inputs: {} },
    3: { class_type: "ImageInvert", inputs: {} },
    4: { class_type: "PreviewImage", inputs: { images: ["3", 0] } },
  };
  const outputIds = ["1", "4"];
  if (!mode) {
    prompt[2] = { class_type: "LoadImage", inputs: { image } };
    prompt[5] = { class_type: "PreviewImage", inputs: { images: ["2", 0] } };
    outputIds.push("5");
  }
  const options = { outputIds, nonce: "fixture", workflow: "fixture",
    checkImages: async (paths) => new Set(paths.filter((path) => path === "keep.png")) };
  return { records, prompt, options };
}

test("normal queue relays a missing loader required before StopX", async () => {
  for (const image of ["", "expired.png [temp]"]) {
    const { records, prompt, options } = fixture(0, image);
    prompt[3].inputs.image = ["2", 0];
    const { relays, lastOutputs } = await planTargetTransfers(prompt, records, options);
    assert.equal(relays.length, 1);
    assert.deepEqual(lastOutputs, []);
    const id = buildControls(prompt, records, { ...options, relays });
    const config = JSON.parse(prompt[id].inputs.config);
    assert.deepEqual(config.stops, ["3"]);
    assert.deepEqual(config.transfers, relays);
    assert.equal(prompt[2].class_type, "WorkflowX_ImageTransferLoader");
    assert.equal(JSON.parse(prompt[2].inputs.settings).inputs.image, image);
  }
});

test("normal queue uses a selected valid image and publishes a fresh source result for later runs", async () => {
  const { records, prompt, options } = fixture();
  const loader = structuredClone(prompt[2]);
  const { relays, lastOutputs } = await planTargetTransfers(prompt, records, options);
  assert.deepEqual(relays, []);
  assert.equal(lastOutputs[0].target, "2");
  const id = buildControls(prompt, records, options);
  assert.deepEqual(JSON.parse(prompt[id].inputs.config).transfers, []);
  assert.deepEqual(prompt[2], loader);
});

for (const mode of [2, 4]) {
  test(`an inactive destination in mode ${mode} still receives the source image`, async () => {
    const { records, prompt, options } = fixture(mode);
    const before = structuredClone(records);
    const plan = await planTargetTransfers(prompt, records, options);
    assert.deepEqual(plan.relays, []);
    assert.equal(plan.lastOutputs[0].target, "2");
    assert.deepEqual(records, before);
    assert.equal(prompt[2], undefined);
  });
}

test("repeated refiner selections use the selected image and reject blank or expired inputs", async () => {
  const { records, prompt, options } = fixture();
  const selected = { ...options, outputIds: ["5"], selective: true };
  const before = structuredClone(prompt);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await planTargetTransfers(prompt, records, selected), { relays: [], lastOutputs: [], placeholders: [] });
    assert.equal(buildControls(prompt, records, selected), null);
  }
  assert.deepEqual(prompt, before);
  for (const image of ["", "expired.png [temp]"]) {
    prompt[2].inputs.image = image;
    await assert.rejects(planTargetTransfers(prompt, records, selected), /needs a source image/);
  }
});

test("a source-only segment forwards the new output without adding a loader or StopX", async () => {
  const { records, prompt, options } = fixture();
  delete prompt[2];
  delete prompt[5];
  const before = structuredClone(prompt);
  const selected = { ...options, outputIds: ["1"], selective: true };
  const plan = await planTargetTransfers(prompt, records, selected);
  assert.deepEqual(plan.relays, []);
  assert.equal(plan.lastOutputs[0].target, "2");
  assert.equal(buildControls(prompt, records, selected), null);
  assert.equal(captureObservers(prompt, records).length, 1);
  assert.deepEqual(prompt, before);
});

test("an unavailable loader never adds a producer from an unqueued or muted branch", async () => {
  const { records, prompt, options } = fixture(0, "");
  await assert.rejects(planTargetTransfers(prompt, records, { ...options, outputIds: ["5"] }), /needs a source image/);
  records.find((r) => r.executionId === "1").node.mode = 2;
  await assert.rejects(planTargetTransfers(prompt, records, options), /needs a source image/);
  records.find((r) => r.executionId === "s").node.mode = 2;
  await assert.rejects(planTargetTransfers(prompt, records, options), /needs a source image/);
});

test("a loader upstream of its own producer needs an existing image", async () => {
  const { records, prompt, options } = fixture(0, "");
  prompt[1].inputs.images = ["2", 0];
  prompt[3].inputs.image = ["2", 0];
  const { relays } = await planTargetTransfers(prompt, records, options);
  assert.throws(() => buildControls(prompt, records, { ...options, relays }), /cycle/);
  assert.equal(prompt[2].class_type, "LoadImage");
  prompt[2].inputs.image = "keep.png";
  assert.deepEqual((await planTargetTransfers(prompt, records, options)).relays, []);
});

test("Last output bootstraps a selective refiner once and keeps its dropdown choice", async () => {
  const { records, prompt, options } = fixture(0, "expired.png [temp]");
  const marker = records.find((r) => r.node.type === TARGET).node;
  marker.properties.workflowx_transfer_mode = "last_output";
  const selected = { 2: prompt[2], 5: prompt[5] };
  let compilations = 0;
  const selective = { ...options, outputIds: ["5"], selective: true, compileSource: async (id) => {
    assert.equal(id, "1");
    compilations++;
    return { 1: prompt[1] };
  } };
  const { relays } = await planTargetTransfers(selected, records, selective);
  const control = buildControls(selected, records, { ...selective, relays });
  assert.equal(selected[2].class_type, "WorkflowX_ImageTransferLoader");
  assert.equal(selected[2].inputs.source_node, "1");
  assert.deepEqual(JSON.parse(selected[control].inputs.config).stops, []);
  assert.equal(marker.properties.workflowx_transfer_mode, "last_output");
  const later = { 2: { ...prompt[2], inputs: { image: "keep.png" } }, 5: prompt[5] };
  assert.deepEqual(await planTargetTransfers(later, records, selective), { relays: [], lastOutputs: [], placeholders: [] });
  assert.equal(compilations, 1);
  assert.deepEqual(Object.keys(later), ["2", "5"]);
});

test("Use in this run explicitly relays a fresh image despite a valid loader selection", async () => {
  const { records, prompt, options } = fixture();
  records.find((r) => r.node.type === TARGET).node.properties.workflowx_transfer_mode = "same_run";
  const { relays, lastOutputs } = await planTargetTransfers(prompt, records, options);
  assert.equal(relays.length, 1);
  assert.deepEqual(lastOutputs, []);
  buildControls(prompt, records, { ...options, relays });
  assert.equal(prompt[2].class_type, "WorkflowX_ImageTransferLoader");
});

test("rejects a required relay source that depends on the stop point", async () => {
  const { records, prompt, options } = fixture(0, "");
  records.find((r) => r.executionId === "t").node.properties.workflowx_transfer_mode = "same_run";
  prompt[1].inputs.images = ["3", 0];
  const { relays } = await planTargetTransfers(prompt, records, options);
  assert.throws(() => buildControls(prompt, records, { ...options, relays }), /cycle/);
});

test("cold start stops at the first save, then restores real loaders as images arrive", async () => {
  const { records, prompt, options } = fixture(0, "expired.png [temp]");
  const stop = records.find((r) => r.executionId === "stop").node;
  stop.properties[SELECT] = { executionId: "1", type: "PreviewImage" };
  const type = "WorkflowX_LoadImageXAdv";
  records.push(
    { executionId: "5", node: { type: "PreviewImage" } },
    { executionId: "6", node: { type } },
    { executionId: "s2", node: { type: SOURCE, properties: { [SELECT]: { executionId: "5", type: "PreviewImage" } } } },
    { executionId: "t2", node: { type: TARGET, properties: { [SELECT]: { executionId: "6", type },
      workflowx_source: { executionId: "s2", type: SOURCE } } } });
  prompt[6] = { class_type: type, inputs: { image: "" } };
  prompt[7] = { class_type: "PreviewImage", inputs: { images: ["6", 0] } };
  options.outputIds.push("7");
  const queue = async () => {
    const p = structuredClone(prompt);
    const plan = await planTargetTransfers(p, records, options);
    const id = buildControls(p, records, { ...options, ...plan });
    return { p, plan, config: JSON.parse(p[id].inputs.config) };
  };
  const cold = await queue();
  assert.deepEqual(cold.config.transfers.map(t => t.source), ["1"]);
  assert.deepEqual(cold.plan.lastOutputs.map(t => t.source), ["5"]);
  assert.equal(cold.p[6].class_type, "WorkflowX_ImageTransferLoaderAdv");
  assert.equal(Object.hasOwn(cold.p[6].inputs, "source_node"), false);
  assert.equal(prompt[6].inputs.image, "");
  stop.mode = 2;
  const full = await queue();
  assert.deepEqual(full.config.stops, []);
  assert.deepEqual(full.config.transfers.map(t => t.source), ["1", "5"]);
  assert.deepEqual(full.plan.placeholders, []);
  stop.mode = 0;
  stop.properties[SELECT] = { executionId: "7", type: "PreviewImage" };
  records.push({ executionId: "7", node: { type: "PreviewImage" } });
  assert.deepEqual((await queue()).config.transfers.map(t => t.source), ["1", "5"]);
  stop.properties[SELECT].executionId = "5";
  assert.equal((await queue()).p[2].inputs.source_node, "1");
  prompt[2].inputs.image = "keep.png";
  const second = await queue();
  assert.deepEqual(second.p[2], prompt[2]);
  assert.equal(second.p[6].inputs.source_node, "5");
  prompt[6].inputs.image = "keep.png";
  const warm = await queue();
  assert.deepEqual(warm.p[6], prompt[6]);
  assert.deepEqual(warm.config.transfers, []);
  assert.deepEqual(warm.plan.placeholders, []);
});

test("multiple writers to one loader fail before queue", async () => {
  const { records, prompt, options } = fixture();
  records.push({ ...structuredClone(records.find((r) => r.executionId === "t")), executionId: "t2" });
  await assert.rejects(planTargetTransfers(prompt, records, options), /Only one/);
});
