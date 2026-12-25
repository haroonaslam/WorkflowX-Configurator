import assert from "node:assert/strict";
import test from "node:test";
import { ADVANCED_ASSEMBLER, EXTERNALS_NODE, EXTERNAL_VALUES, REFERENCE_SETTINGS, syncExternalFields } from "../web/js/workflowx_externals.mjs";
import { bindAssemblerReferences } from "../web/js/workflowx_assembler_references.mjs";

const assembler = keys => ({
  type: ADVANCED_ASSEMBLER,
  properties: { [REFERENCE_SETTINGS]: { externalSource: "1", externalKeys: keys } },
});

test("a shared key survives changes to another assembler until its last declaration is removed", () => {
  const source = { id: 1, type: EXTERNALS_NODE, properties: {} };
  const a = assembler(["<LIGHT>"]), b = assembler(["<LIGHT>"]);
  const graph = { nodes: [source, a, b] };
  syncExternalFields(graph);
  source.properties[EXTERNAL_VALUES][0].value = "daylight";
  a.properties[REFERENCE_SETTINGS].externalKeys = ["<NEW>"];
  syncExternalFields(graph);
  assert.deepEqual(source.properties[EXTERNAL_VALUES], [{ key: "<NEW>", value: "" }, { key: "<LIGHT>", value: "daylight" }]);
  graph.nodes.pop();
  syncExternalFields(graph);
  graph.nodes.push(b);
  syncExternalFields(graph);
  assert.equal(source.properties[EXTERNAL_VALUES][1].value, "");
});

test("missing pair validation uses the active slots, prefix and segment scope", () => {
  const node = assembler(["<MISSING>"]);
  node.properties[REFERENCE_SETTINGS].autoAdd = [{ section: "prompt_2", text: "<MISSING>", delimiter: "newline" }];
  const inventory = { instances: [{ node, localId: "3", executionId: "9:3" }] };
  const inputs = { "prompts.prompt_1": ["9:4", 0], "prompts.prompt_2": "plain", disabled_slots: '["prompt_2"]' };
  const result = { output: { "9:3": { class_type: ADVANCED_ASSEMBLER, inputs },
    "9:4": { class_type: "PrimitiveStringMultiline", inputs: { value: "plain" } } } };
  bindAssemblerReferences(result, inventory);
  inputs.disabled_slots = "[]";
  assert.doesNotThrow(() => bindAssemblerReferences(result, inventory, { targetId: "unrelated" }));
  assert.throws(() => bindAssemblerReferences(result, inventory), /#9:3.*<MISSING>/);
  inputs.disabled_slots = '["prompt_2"]';
  result.output["9:4"].inputs.value = "<MISSING>";
  assert.throws(() => bindAssemblerReferences(result, inventory), /Reference Settings/);
});
