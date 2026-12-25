import assert from "node:assert/strict";
import test from "node:test";
import { ADVANCED_ASSEMBLER, REFERENCE_SETTINGS, bindAssemblerReferences } from "../web/js/workflowx_assembler_references.mjs";

function fixture({ preset = "minimax", muted = true, prefix = "", separatePrompt = false, keepMutedSocket = false } = {}) {
  const id = (localId) => prefix + String(localId);
  const link = (localId) => [id(localId), 0];
  const record = (localId, node) => ({ localId: String(localId), executionId: id(localId), node });
  const socket = (number) => preset === "klein" ? `images.image${number}` : `images.image_${number}`;
  const binding = (number, section, token, data = {}) => ({ section, socket: socket(number), token, target: String(number + 10), ...data });
  const settings = {
    preset,
    receiver: "32",
    destination: separatePrompt ? "4" : "32",
    promptInput: separatePrompt ? "text" : "prompt",
    bindings: [
      binding(0, "prompt_1", "<FACE_REF>", { required: true }),
      binding(2, "prompt_2", "<HAND_REF>"),
      binding(10, "prompt_6", "<BODY_REF>", { description: "body sheet" }),
    ],
  };
  const receiver = {
    class_type: "Conditioning",
    inputs: {
      [socket(10)]: link(20),
      [socket(0)]: link(10),
      [socket(3)]: link(13), // Unbound, but counts toward the active number.
      ...(!muted || keepMutedSocket ? { [socket(2)]: link(12) } : {}),
      ...(separatePrompt ? { positive: link(4) } : { prompt: link(41) }),
    },
  };
  const output = {
    [id(87)]: {
      class_type: ADVANCED_ASSEMBLER,
      inputs: {
        "prompts.prompt_1": link(1),
        "prompts.prompt_2": link(2),
        "prompts.prompt_6": link(6),
        disabled_slots: '["prompt_7"]',
      },
    },
    [id(32)]: receiver,
    [id(41)]: { class_type: "ComfySwitchNode", inputs: { on_false: link(87), on_true: link(44) } },
    ...(separatePrompt ? { [id(4)]: { class_type: "CLIPTextEncode", inputs: { text: link(41) } } } : {}),
  };
  const inventory = { instances: [
    record(87, { properties: { [REFERENCE_SETTINGS]: settings } }),
    record(32, { inputs: [10, 0, 2, 3].map((number) => ({ name: socket(number), type: "IMAGE" })) }),
    record(10, { mode: 0 }),
    record(12, { mode: muted ? 2 : 0 }),
    record(20, { mode: 0 }),
  ] };
  return { result: { output }, inventory, settings, id, socket };
}

test("a section stays active with a muted sibling and keeps socket numbering", () => {
  const { result, inventory, settings } = fixture();
  settings.bindings[1].section = "prompt_1";
  settings.order = ["prompt_6", "prompt_1"];
  bindAssemblerReferences(result, inventory);
  const inputs = result.output[87].inputs;
  assert.deepEqual(JSON.parse(inputs.text_options).order, settings.order);
  assert.deepEqual(JSON.parse(inputs.disabled_slots), ["prompt_7"]);
  assert.deepEqual(JSON.parse(inputs.reference_bindings), {
    "<FACE_REF>": "<Picture 1>", "<HAND_REF>": null, "<BODY_REF>": "<Picture 3>",
  });
});

test("compacts surviving numeric sockets and resolves after the enhancement switch", () => {
  const { result, inventory } = fixture();
  bindAssemblerReferences(result, inventory);
  const resolver = result.output[result.output[32].inputs.prompt[0]];
  assert.deepEqual(resolver.inputs.prompt, ["41", 0]);
  assert.deepEqual(JSON.parse(resolver.inputs.bindings), {
    "<FACE_REF>": "<Picture 1>", "<HAND_REF>": null, "<BODY_REF>": "<Picture 3>",
  });
  assert.deepEqual(JSON.parse(result.output[87].inputs.disabled_slots), ["prompt_7", "prompt_2"]);
  assert.match(result.output[87].inputs.reference_map, /BODY_REF.*Picture 3/);
});

test("uses Qwen plain wording and supports scoped execution IDs", () => {
  const { result, inventory, id } = fixture({ preset: "qwen", muted: false, prefix: "8:" });
  bindAssemblerReferences(result, inventory);
  const resolver = result.output[result.output[id(32)].inputs.prompt[0]];
  assert.equal(JSON.parse(resolver.inputs.bindings)["<BODY_REF>"], "the body sheet in image 4");
  assert.deepEqual(JSON.parse(result.output[id(87)].inputs.disabled_slots), ["prompt_7"]);
});

test("uses descriptive Klein references and patches the separate text encoder", () => {
  const { result, inventory } = fixture({ preset: "klein", separatePrompt: true });
  bindAssemblerReferences(result, inventory);
  assert.deepEqual(result.output[32].inputs.positive, ["4", 0]);
  const resolver = result.output[result.output[4].inputs.text[0]];
  assert.equal(JSON.parse(resolver.inputs.bindings)["<BODY_REF>"], "the body sheet");
});

test("preserves bound mutes when Segment Run compiles the branch as active", () => {
  const { result, inventory, socket } = fixture({ keepMutedSocket: true });
  bindAssemblerReferences(result, inventory, { targetId: "32" });
  assert.equal(result.output[32].inputs[socket(2)], undefined);
});

test("reports a mute target that leaves its image connected", () => {
  const { result, inventory } = fixture({ keepMutedSocket: true });
  assert.throws(() => bindAssemblerReferences(result, inventory), /muted but .* still connected/);
});

test("leaves an enabled reference unresolved when its image is absent", () => {
  const { result, inventory, socket } = fixture({ muted: false });
  delete result.output[32].inputs[socket(2)];
  bindAssemblerReferences(result, inventory);
  const inputs = result.output[87].inputs;
  assert.equal(JSON.parse(inputs.reference_bindings)["<HAND_REF>"], null);
  assert.match(inputs.reference_map, /<HAND_REF> → no queued image/);
  assert.equal(JSON.parse(inputs.reference_bindings)["<BODY_REF>"], "<Picture 3>");
});

test("supports custom wording and displayed socket order", () => {
  const { result, inventory, settings } = fixture({ preset: "custom" });
  settings.bindings[0].required = false;
  settings.wording = "@Image{n} ({role})";
  bindAssemblerReferences(result, inventory);
  const resolver = result.output[result.output[32].inputs.prompt[0]];
  assert.equal(JSON.parse(resolver.inputs.bindings)["<BODY_REF>"], "@Image1 (body sheet)");
});

test("rejects removal of a required edit base", () => {
  const { result, inventory } = fixture();
  inventory.instances.find(({ localId }) => localId === "10").node.mode = 2;
  assert.throws(() => bindAssemblerReferences(result, inventory), /required edit base <FACE_REF> is muted/);
});

test("prepares the resolved output without modifying a directly wired consumer", () => {
  const { result, inventory, settings } = fixture();
  delete settings.destination;
  delete settings.promptInput;
  result.output[32].inputs.prompt = ["87", 2];
  bindAssemblerReferences(result, inventory);
  assert.deepEqual(result.output[32].inputs.prompt, ["87", 2]);
  assert.equal(Object.keys(result.output).length, 3);
  assert.equal(JSON.parse(result.output[87].inputs.reference_bindings)["<BODY_REF>"], "<Picture 3>");
});

test("supports descriptive text bindings without an image receiver or mute target", () => {
  const { result, inventory, settings } = fixture({ preset: "custom" });
  delete settings.receiver;
  delete settings.destination;
  settings.wording = "{role}";
  settings.bindings = [
    { section: "prompt_1", token: "<FACE_REF>", description: "the face portrait" },
    { section: "prompt_2", token: "<HAND_REF>", description: "the hand portrait" },
  ];
  result.output[87].inputs.disabled_slots = '["prompt_2"]';
  result.output[87].inputs["prompts.prompt_1"] = "Use <FACE_REF>";
  bindAssemblerReferences(result, inventory, { targetId: "41" });
  assert.deepEqual(JSON.parse(result.output[87].inputs.reference_bindings), {
    "<FACE_REF>": "the face portrait", "<HAND_REF>": null,
  });
  assert.equal(result.output[87].inputs.reference_map, "<FACE_REF> → the face portrait\n<HAND_REF> → off");
});

test("requires a receiver when custom wording uses a reference number", () => {
  const { result, inventory, settings } = fixture({ preset: "custom" });
  delete settings.receiver;
  assert.throws(() => bindAssemblerReferences(result, inventory), /active image receiver/);
});

test("leaves unconfigured assembly alone", () => {
  const { result, inventory, settings } = fixture();
  settings.bindings = [];
  const original = structuredClone(result);
  bindAssemblerReferences(result, inventory);
  assert.deepEqual(result, original);
});

test("passes text replacements and aliases to the assembler without image bindings", () => {
  const { result, inventory, settings } = fixture();
  settings.bindings = [];
  settings.sectionRules = [{ find: "SECTION_{n}_FACE", replace: "SECTION {n}", alias: "{{section:face}}" }];
  settings.autoAdd = [{ section: "prompt_1", text: "MAIN PROMPT:", delimiter: "newline" }];
  settings.expanders = [{ key: "{{style}}", value: "Neutral light" }];
  bindAssemblerReferences(result, inventory);
  assert.deepEqual(JSON.parse(result.output[87].inputs.section_rules), settings.sectionRules);
  assert.deepEqual(JSON.parse(result.output[87].inputs.text_options), { autoAdd: settings.autoAdd, expanders: settings.expanders });
  assert.deepEqual(result.output[32].inputs.prompt, ["41", 0]);
});

test("global socket switch changes numbering without changing block state", () => {
  for (const segment of [false, true]) {
    for (const enabled of [false, true]) {
      const { result, inventory, settings, socket } = fixture({ prefix: "7:" });
      settings.globalBindings = [{ token: "<ENV_REF>", socket: socket(3), enabled, showOnNode: false }];
      bindAssemblerReferences(result, inventory, segment ? { targetId: "7:32" } : {});
      const inputs = result.output["7:87"].inputs;
      const roles = JSON.parse(inputs.reference_bindings);
      assert.equal(roles["<ENV_REF>"], enabled ? "<Picture 2>" : null);
      assert.equal(roles["<BODY_REF>"], enabled ? "<Picture 3>" : "<Picture 2>");
      assert.equal(Object.hasOwn(result.output["7:32"].inputs, socket(3)), enabled);
      assert.deepEqual(JSON.parse(inputs.disabled_slots), ["prompt_7", "prompt_2"]);
    }
  }
});

test("global mute target does not mute its former text section", () => {
  const { result, inventory, settings } = fixture();
  const { section, ...hand } = settings.bindings.splice(1, 1)[0];
  settings.globalBindings = [hand];
  bindAssemblerReferences(result, inventory);
  const inputs = result.output[87].inputs;
  assert.equal(JSON.parse(inputs.reference_bindings)[hand.token], null);
  assert.ok(!JSON.parse(inputs.disabled_slots).includes(section));
});

test("rejects duplicate tags across block and global bindings", () => {
  const { result, inventory, settings, socket } = fixture();
  settings.globalBindings = [{ token: "<HAND_REF>", socket: socket(3) }];
  assert.throws(() => bindAssemblerReferences(result, inventory), /repeated role token <HAND_REF>/);
});

test("assemblers sharing a receiver agree on the numbers after a global socket is disabled", () => {
  const { result, inventory, settings, socket } = fixture();
  const later = { receiver: settings.receiver, preset: settings.preset,
    globalBindings: [{ token: "<EXTRA>", socket: socket(3), enabled: false }] };
  inventory.instances.push({ localId: "99", executionId: "99", node: { properties: { [REFERENCE_SETTINGS]: later } } });
  result.output[99] = { class_type: ADVANCED_ASSEMBLER, inputs: {} };
  bindAssemblerReferences(result, inventory);
  assert.equal(JSON.parse(result.output[87].inputs.reference_bindings)["<BODY_REF>"], "<Picture 2>");
});
