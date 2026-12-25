import { ADVANCED_ASSEMBLER, isExternalProvider, EXTERNAL_VALUES, REFERENCE_SETTINGS } from "./workflowx_externals.mjs";
export { ADVANCED_ASSEMBLER, REFERENCE_SETTINGS };

export const REFERENCE_PRESETS = {
  minimax: { label: "MiniMax H3 Image (local)", wording: "<Picture {n}>", numericSockets: true },
  qwen: { label: "Qwen Image 2.1 (local)", wording: "the {role} in image {n}", numericSockets: true },
  klein: { label: "FLUX.3 Klein · Set Reference Multi Latent", wording: "the {role}", numericSockets: true },
  custom: { label: "Custom · use socket order", wording: "image {n}", numericSockets: false },
};

export const validRoleToken = (token) => /^<[A-Za-z_][A-Za-z0-9_]*>$/.test(token);
const isLink = (value) => Array.isArray(value) && value.length === 2 && Number.isInteger(value[1]);

export function referenceWording(settings) {
  if (settings.preset === "custom") return settings.wording?.trim() || REFERENCE_PRESETS.custom.wording;
  return REFERENCE_PRESETS[settings.preset]?.wording ?? REFERENCE_PRESETS.custom.wording;
}

export function imageSockets(node, preset) {
  const sockets = (node?.inputs ?? []).filter((input) => input.type === "IMAGE").map(({ name }) => name);
  if (!REFERENCE_PRESETS[preset]?.numericSockets) return sockets;
  const number = (name) => Number(name.match(/(?:^|\.)image_?(\d+)$/)?.[1]);
  return sockets.filter((name) => Number.isInteger(number(name))).sort((a, b) => number(a) - number(b));
}

function describeRole(token) {
  const label = token.slice(1, -1).replace(/_REF$/i, "").replaceAll("_", " ").toLowerCase();
  return label ? label + " reference" : "reference";
}

function upstreamIds(output, targetId) {
  const ids = new Set();
  const stack = [String(targetId)];
  while (stack.length) {
    const id = stack.pop();
    if (ids.has(id)) continue;
    ids.add(id);
    for (const input of Object.values(output[id]?.inputs ?? {})) {
      if (isLink(input)) stack.push(String(input[0]));
    }
  }
  return ids;
}

function bindTextOptions(entry, settings, source, output, executionId) {
  const keys = settings?.externalKeys ?? [];
  if (!(keys.length || settings?.order?.length || settings?.autoAdd?.length || settings?.expanders?.length)) return;
  const options = { autoAdd: settings.autoAdd, order: settings.order, expanders: settings.expanders };
  if (keys.length) {
    const paired = isExternalProvider(source);
    const values = new Map((paired ? source.properties?.[EXTERNAL_VALUES] ?? [] : []).map(({ key, value }) => [key, value]));
    options.externals = keys.map(key => ({ key, value: paired ? values.get(key) ?? "" : null }));
    if (!paired) {
      options.assembler = executionId;
      // Reject known source text at queue time. Computed strings are checked by the
      // same single-pass matcher in the assembler when their upstream values arrive.
      const disabled = new Set(JSON.parse(entry.inputs.disabled_slots || "[]"));
      const prefixes = new Map((settings.autoAdd ?? []).map(row => [row.section, row]));
      const literals = [...keys].filter(Boolean).sort((a, b) => b.length - a.length);
      const escape = key => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(literals.map(escape).join("|"), "g");
      for (const [input, sourceValue] of Object.entries(entry.inputs)) {
        if (!input.startsWith("prompts.")) continue;
        const slot = input.slice(8);
        if (disabled.has(slot)) continue;
        let text = sourceValue;
        if (isLink(text)) {
          const upstream = output[text[0]];
          text = text[1] === 0 && ["PrimitiveString", "PrimitiveStringMultiline"].includes(upstream?.class_type)
            ? upstream.inputs.value : undefined;
        }
        const prefix = prefixes.get(slot);
        // A directly joined unknown string could complete a longer overlapping key.
        if (typeof text !== "string" && prefix?.delimiter !== "newline") continue;
        const literal = (prefix ? prefix.text + (prefix.delimiter === "newline" ? "\n" : "") : "") + (text ?? "");
        const match = literal.match(pattern)?.[0];
        if (match) {
          throw new Error(`Prompt AssemblerX Advanced #${executionId}: select a PromptX Externals node for ${match} in Reference Settings → Externals.`);
        }
      }
    }
  }
  entry.inputs.text_options = JSON.stringify(options);
}

// Run after ComfyUI has removed muted inputs and WorkflowX has resolved relays and selectors.
export function bindAssemblerReferences(result, inventory, { targetId } = {}) {
  const output = result?.output;
  if (!output) return result;
  const records = new Map(inventory.instances.map((record) => [record.executionId, record]));
  const segment = targetId != null;
  const reachable = segment ? upstreamIds(output, targetId) : null;
  const patchedDestinations = new Set();

  // A receiver may supply image numbers to more than one assembler. Apply socket-only
  // switches before any of them computes its numbering, regardless of canvas order.
  for (const { node, localId, executionId } of inventory.instances) {
    if (output[executionId]?.class_type !== ADVANCED_ASSEMBLER) continue;
    const settings = node.properties?.[REFERENCE_SETTINGS];
    if (!settings?.globalBindings?.length || !settings.receiver) continue;
    const prefix = executionId.slice(0, executionId.length - localId.length);
    const receiverId = prefix + settings.receiver;
    if (segment && !reachable.has(receiverId) && !reachable.has(executionId)
      && !reachable.has(prefix + settings.destination)) continue;
    const receiver = output[receiverId];
    if (!receiver) continue;
    for (const binding of settings.globalBindings) {
      if (!binding.target && binding.enabled === false && binding.socket) delete receiver.inputs[binding.socket];
    }
  }

  for (const { node, localId, executionId } of inventory.instances) {
    const entry = output[executionId];
    if (entry?.class_type !== ADVANCED_ASSEMBLER) continue;
    const settings = node.properties?.[REFERENCE_SETTINGS];
    if (settings?.sectionRules?.length) entry.inputs.section_rules = JSON.stringify(settings.sectionRules);
    const globals = new Set(settings?.globalBindings ?? []);
    const bindings = [...(settings?.bindings ?? []), ...globals];
    const prefix = executionId.slice(0, executionId.length - localId.length);
    const receiverId = settings?.receiver ? prefix + settings.receiver : null;
    const destinationId = settings?.destination ? prefix + settings.destination : null;
    if (segment && !reachable.has(executionId) && !reachable.has(destinationId) && !reachable.has(receiverId)) continue;
    const source = settings?.externalSource && records.get(prefix + settings.externalSource)?.node;
    if (!bindings.length) {
      bindTextOptions(entry, settings, source, output, executionId);
      continue;
    }
    const fail = (message) => {
      throw new Error(`Prompt AssemblerX Advanced #${executionId}: ${message}`);
    };
    const receiver = receiverId && output[receiverId];
    const destination = destinationId && output[destinationId];
    const wording = referenceWording(settings);
    const numbered = wording.includes("{n}");
    if ((numbered || bindings.some(({ socket }) => socket)) && !receiver) {
      fail("Select an active image receiver for bindings that use image sockets or reference numbers.");
    }
    const promptInput = settings.promptInput;
    const destinationKey = JSON.stringify([destinationId, promptInput]);
    if (destinationId && !segment && !destination) fail("The configured prompt destination is missing or inactive.");
    if (destination) {
      if (!Object.hasOwn(destination.inputs, promptInput)) fail("The selected prompt destination input is missing.");
      if (patchedDestinations.has(destinationKey)) fail("This prompt input is already bound to another assembler.");
    }

    const sockets = receiver ? imageSockets(records.get(receiverId)?.node, settings.preset) : [];
    const activeSections = new Map();
    const claimedSockets = new Set();
    const claimedRoles = new Set();
    const disabled = new Set(JSON.parse(entry.inputs.disabled_slots || "[]"));
    const states = [];
    for (const binding of bindings) {
      const { section, socket, token, target } = binding;
      const global = globals.has(binding);
      if (global && !socket && !target) fail(`Select an image socket or mute target for ${token}.`);
      if (!validRoleToken(token) || claimedRoles.has(token)) fail(`Invalid or repeated role token ${token}.`);
      if (!global && !Object.hasOwn(entry.inputs, "prompts." + section)) {
        fail(`Select a connected prompt section for ${token}.`);
      }
      if ((numbered || binding.required) && !socket) fail(`Select an image socket for ${token}.`);
      if (socket && (claimedSockets.has(socket) || !sockets.includes(socket))) fail(`Select a unique image socket for ${token}.`);
      const targetRecord = target && records.get(prefix + target);
      if ((!global && socket && !targetRecord) || (target && (!targetRecord || target === localId || target === settings.receiver || target === settings.destination))) {
        fail(`Select an upstream mute target for ${token}.`);
      }
      claimedRoles.add(token);
      if (socket) claimedSockets.add(socket);
      const muted = targetRecord ? targetRecord.node.mode === 2 : global ? binding.enabled === false : disabled.has(section);
      if (muted && binding.required) fail(`The required edit base ${token} is muted.`);
      if (socket) {
        if (muted && segment) delete receiver.inputs[socket];
        const attached = isLink(receiver.inputs[socket]);
        if (muted && attached) fail(`${token} is muted but ${socket} is still connected. Check the mute target.`);
      }
      if (!global && targetRecord) activeSections.set(section, activeSections.get(section) || !muted);
      states.push({ binding, muted });
    }
    for (const [section, active] of activeSections) {
      if (active) disabled.delete(section);
      else disabled.add(section);
    }

    const order = sockets.filter((name) => isLink(receiver.inputs[name]));
    const roles = Object.create(null);
    const debug = [];
    for (const { binding, muted: targetMuted } of states) {
      const muted = globals.has(binding) || binding.target ? targetMuted : disabled.has(binding.section);
      const index = order.indexOf(binding.socket) + 1;
      if (binding.required && index !== 1) fail(`Required edit base ${binding.token} must be the first active reference.`);
      const role = binding.description?.trim() || describeRole(binding.token);
      const unavailable = Boolean(binding.socket && !index);
      roles[binding.token] = muted || unavailable ? null : wording.replace(/\{(n|role)\}/g, (_, field) => field === "n" ? String(index) : role);
      const imageLabel = index ? `image ${index} · ` : "";
      const status = muted ? "off" : unavailable ? "no queued image" : imageLabel + roles[binding.token];
      debug.push(`${binding.token} → ${status}`);
    }

    entry.inputs.disabled_slots = JSON.stringify([...disabled]);
    bindTextOptions(entry, settings, source, output, executionId);
    entry.inputs.reference_map = debug.join("\n");
    entry.inputs.reference_bindings = JSON.stringify(roles);
    if (!destination) continue;
    let nextId = `workflowx-assembler-references-${executionId}`;
    while (Object.hasOwn(output, nextId)) nextId += "-";
    output[nextId] = {
      class_type: "WorkflowXResolveAssemblerReferences",
      inputs: { prompt: destination.inputs[promptInput], bindings: entry.inputs.reference_bindings },
      _meta: { title: "Prompt AssemblerX Advanced · resolve references" },
    };
    destination.inputs[promptInput] = [nextId, 0];
    patchedDestinations.add(destinationKey);
  }
  return result;
}
