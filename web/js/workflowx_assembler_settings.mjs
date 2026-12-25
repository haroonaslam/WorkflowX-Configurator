import { isExternalProvider, syncExternalFields } from "./workflowx_externals.mjs";
import { graphNodes } from "./key_config_graph.mjs";
import { imageSockets, REFERENCE_PRESETS, REFERENCE_SETTINGS, referenceWording, validRoleToken } from "./workflowx_assembler_references.mjs";

const nodeLabel = (node) => `${node.title || node.type} (#${node.id})`;
const findNode = (nodes, id) => nodes.find((node) => String(node.id) === id);
const openDialogs = new WeakMap();

export function changeAssemblerGraph(node, canvas, change) {
  const graph = node.graph?.rootGraph ?? node.graph;
  graph?.beforeChange?.();
  canvas?.emitBeforeChange?.();
  try {
    change();
  } finally {
    graph?.afterChange?.();
    canvas?.emitAfterChange?.();
    graph?.setDirtyCanvas?.(true, true);
  }
}

function promptInputs(node) {
  const sockets = (node?.inputs ?? []).filter(({ type }) => type === "STRING").map(({ name }) => name);
  const widgets = (node?.widgets ?? []).filter(({ name }) => /^(prompt|text|positive_prompt)$/.test(name));
  return [...new Set([...sockets, ...widgets.map(({ name }) => name)])];
}

function select(entries, value, placeholder) {
  const element = document.createElement("select");
  element.add(new Option(placeholder, ""));
  for (const [id, text] of entries) element.add(new Option(text, id));
  if (value && !entries.some(([id]) => id === value)) {
    element.add(new Option(`Unavailable (${value})`, value));
  }
  element.value = value || "";
  return element;
}

function textInput(value, placeholder) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value ?? "";
  input.placeholder = placeholder;
  input.autocomplete = "off";
  return input;
}

function multiline(value, placeholder) {
  const input = document.createElement("textarea");
  input.value = value ?? "";
  input.placeholder = placeholder;
  input.rows = 3;
  return input;
}

function field(parent, title, input, help, example) {
  const label = document.createElement("label");
  const caption = document.createElement("span");
  caption.textContent = title;
  label.title = input.title = example ? `${help} Example: ${example}` : help;
  label.append(caption, input);
  if (example) {
    const hint = document.createElement("small");
    hint.textContent = example;
    label.append(hint);
  }
  parent.append(label);
}

function button(text, action) {
  const item = document.createElement("button");
  item.type = "button";
  item.textContent = text;
  item.onclick = action;
  return item;
}

function panelSection(title, description) {
  const section = document.createElement("section");
  section.className = "workflowx-assembler-panel";
  const heading = document.createElement("h3");
  heading.textContent = title;
  const intro = document.createElement("p");
  intro.textContent = description;
  section.append(heading, intro);
  return section;
}

function editableRows(panel, entries, addLabel, emptyText, newEntry, renderFields) {
  const toolbar = document.createElement("div");
  toolbar.className = "workflowx-assembler-toolbar";
  const list = document.createElement("div");
  toolbar.append(button(addLabel, () => {
    entries.push(newEntry());
    render();
    list.lastElementChild?.querySelector("input, select, textarea")?.focus();
  }));
  panel.append(toolbar, list);

  function render() {
    list.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement("p");
      empty.textContent = emptyText;
      list.append(empty);
    }
    for (const [index, entry] of entries.entries()) {
      const row = document.createElement("div");
      row.className = "workflowx-assembler-rule workflowx-assembler-fields";
      renderFields(row, entry);
      row.append(button("Remove", () => { entries.splice(index, 1); render(); }));
      list.append(row);
    }
  }
  render();
}

export function openAssemblerSettings(node, canvas, rows) {
  const current = openDialogs.get(node);
  if (current?.isConnected && current.open) {
    current.focus();
    return;
  }
  const saved = node.properties?.[REFERENCE_SETTINGS];
  // Workflow properties may be reactive proxies. Copy the plain settings and each row independently.
  const draft = { preset: "minimax", ...saved };
  const nodes = graphNodes(node.graph).filter((candidate) => candidate !== node);
  const selected = (saved?.bindings ?? []).map((binding) => ({ ...binding }));
  const globals = (saved?.globalBindings ?? []).map(binding => ({ ...binding }));
  const pendingModes = new Map();
  const rules = (saved?.sectionRules ?? []).map((rule) => ({ ...rule }));
  const autoAdd = (saved?.autoAdd ?? []).map((entry) => ({ ...entry }));
  const expanders = (saved?.expanders ?? []).map((entry) => ({ ...entry }));
  const externals = (saved?.externalKeys ?? []).map(key => ({ key }));
  delete draft.sectionAliases;
  const dialog = document.createElement("dialog");
  dialog.className = "workflowx-assembler-settings";
  dialog.setAttribute("aria-label", "Reference Settings");
  const form = document.createElement("form");
  form.method = "dialog";
  const header = document.createElement("header");
  const title = document.createElement("h2");
  title.textContent = "Reference Settings";
  const intro = document.createElement("p");
  intro.textContent = "Configure image references, text bindings, block prefixes, and expanders.";
  header.append(title, intro);
  const navigation = document.createElement("nav");
  navigation.className = "workflowx-assembler-tabs";
  navigation.setAttribute("aria-label", "Settings views");
  header.append(navigation);
  const content = document.createElement("div");
  content.className = "workflowx-assembler-content";
  const references = document.createElement("div");
  const globalPanel = panelSection("Global Ref Control", "Bind a reference independently of prompt blocks. Model wording and image receiver come from Image references.");
  const globalList = document.createElement("div");
  globalPanel.append(globalList);
  const numbering = document.createElement("div");
  const prefixes = document.createElement("div");
  const expansions = document.createElement("div");
  const externalPanel = document.createElement("div");
  const tabs = new Map();
  for (const [key, label, panel] of [
    ["references", "Image references", references],
    ["globalRefs", "Global Ref Control", globalPanel],
    ["bindings", "Custom Text Bindings", numbering],
    ["autoAdd", "Auto Add", prefixes],
    ["expanders", "Expanders", expansions],
    ["externals", "Externals", externalPanel],
  ]) {
    const tab = button(label, () => showView(key));
    tabs.set(key, { tab, panel });
    navigation.append(tab);
    content.append(panel);
  }
  function showView(view) {
    for (const [key, { tab, panel }] of tabs) {
      panel.hidden = key !== view;
      tab.setAttribute("aria-pressed", String(key === view));
    }
  }
  showView("references");
  const routing = panelSection("Prompt routing", "Use resolved_prompt for finished text. Set a destination only when a prompt enhancer should see the original role tokens.");
  const controls = document.createElement("div");
  controls.className = "workflowx-assembler-fields";
  routing.append(controls);
  const bindings = panelSection("Section bindings", "Add a reference for each image. The section switch controls all its linked images. You can reuse each token anywhere in the prompt.");
  const bindingList = document.createElement("div");
  bindings.append(bindingList);
  references.append(routing, bindings);
  const numberPanel = panelSection("Find and replace", "Optional aliases reuse the same resolved replacement elsewhere. Each enabled block that matches a Find value counts once for numbering.");
  const ruleToolbar = document.createElement("div");
  ruleToolbar.className = "workflowx-assembler-toolbar";
  const ruleList = document.createElement("div");
  const addPair = button("Add pair", () => {
    rules.push({ find: "", replace: "" });
    renderRules();
    ruleList.lastElementChild?.querySelector("input")?.focus();
  });
  const examples = button("Add numbering examples", () => {
    for (const marker of ["SECTION {n}", "Section {a}"]) {
      if (!rules.some(({ find }) => find === marker)) rules.push({ find: marker, replace: marker });
    }
    renderRules();
  });
  examples.title = "Adds SECTION {n} → SECTION 1, SECTION 2 and Section {a} → Section A, Section B.";
  ruleToolbar.append(addPair, examples);
  numberPanel.append(ruleToolbar, ruleList);
  numbering.append(numberPanel);

  function renderRules() {
    ruleList.replaceChildren();
    if (!rules.length) {
      const empty = document.createElement("p");
      empty.textContent = "Add a pair or load the examples to get started.";
      ruleList.append(empty);
    }
    for (const [index, rule] of rules.entries()) {
      const row = document.createElement("div");
      row.className = "workflowx-assembler-rule workflowx-assembler-fields";
      const find = textInput(rule.find, "SECTION {n}");
      const replace = textInput(rule.replace, "SECTION {n}");
      const alias = textInput(rule.alias, "{{section:face}}");
      const preview = document.createElement("p");
      preview.className = "workflowx-assembler-rule-preview";
      const update = () => {
        const formatted = replace.value.replaceAll("{n}", "2").replaceAll("{a}", "B");
        const token = alias.value.trim();
        preview.textContent = find.value && replace.value
          ? `At position 2: ${find.value} → ${formatted}${token ? ` · ${token} → ${formatted}` : ""}`
          : "";
      };
      find.oninput = () => { rule.find = find.value; update(); };
      replace.oninput = () => { rule.replace = replace.value; update(); };
      alias.oninput = () => { rule.alias = alias.value.trim(); update(); };
      const remove = button("Remove", () => { rules.splice(index, 1); renderRules(); });
      remove.setAttribute("aria-label", `Remove replacement pair ${index + 1}`);
      field(row, "Find in section", find, "Enter the exact text to match. The braces in this field are literal.", "SECTION {n} or Section {a}");
      field(row, "Replace with", replace, "Use {n} for 1, 2, 3 or {a} for A, B, C. You can also enter fixed text.", "SECTION {n} → SECTION 2 at position 2");
      field(row, "Alias (optional)", alias, "Type this exact token elsewhere to reuse the result of Replace with. Use a distinct Find marker for a numbered alias if multiple blocks use the same marker.", "{{section:face}} → SECTION 2");
      row.append(remove, preview);
      ruleList.append(row);
      update();
    }
  }
  renderRules();

  const prefixPanel = panelSection("Text before a block", "Insert text immediately before the selected block when it is enabled.");
  const blockChoices = rows.map(({ name, title }) => [name, `${title} · ${name}`]);
  prefixes.append(prefixPanel);
  editableRows(prefixPanel, autoAdd, "Add prefix", "No prefixes configured.", () => ({
    section: "", text: "", delimiter: "newline",
  }), (row, entry) => {
    const block = select(blockChoices, entry.section, "Choose a block");
    const text = multiline(entry.text, "MAIN PROMPT:");
    const delimiter = document.createElement("select");
    delimiter.add(new Option("Newline", "newline"));
    delimiter.add(new Option("None", "none"));
    delimiter.value = entry.delimiter;
    block.onchange = () => { entry.section = block.value; };
    text.oninput = () => { entry.text = text.value; };
    delimiter.onchange = () => { entry.delimiter = delimiter.value; };
    field(row, "Block", block, "Choose the block that receives this prefix.");
    field(row, "Text", text, "Enter the text to insert immediately before the block.");
    field(row, "Delimiter", delimiter, "Choose a line break or join the prefix directly to the block.");
  });

  const expanderPanel = panelSection("Key and expanded text", "Use a key anywhere in an enabled prompt block or prefix. Each exact key is expanded once before text bindings and image references are resolved.");
  expansions.append(expanderPanel);
  editableRows(expanderPanel, expanders, "Add expander", "No expanders configured.", () => ({
    key: "", value: "",
  }), (row, entry) => {
    row.classList.add("workflowx-assembler-text-row");
    const key = textInput(entry.key, "{{style}}");
    const value = multiline(entry.value, "Neutral photorealistic photograph.");
    key.oninput = () => { entry.key = key.value; };
    value.oninput = () => { entry.value = value.value; };
    field(row, "Key", key, "Type the exact key used in the prompt.");
    field(row, "Expanded text", value, "Enter the text that replaces the key. Multiple lines are supported.");
  });

  const source = select(nodes.filter(isExternalProvider)
    .map(item => [String(item.id), nodeLabel(item)]), draft.externalSource, "Choose a PromptX Externals node");
  source.onchange = () => { draft.externalSource = source.value; };
  field(externalPanel, "PromptX Externals", source, "Select the node where you edit these values.");
  editableRows(externalPanel, externals, "Add external key", "No external keys configured.",
    () => ({ key: "" }), (row, entry) => {
      const input = textInput(entry.key, "<LIGHTING>");
      input.oninput = () => { entry.key = input.value; };
      field(row, "Key", input, "Enter the exact text to replace in enabled blocks.");
    });

  const error = document.createElement("p");
  error.setAttribute("role", "alert");
  const footer = document.createElement("footer");
  const cancel = button("Cancel", () => dialog.close());
  const save = document.createElement("button");
  save.textContent = "Save settings";
  save.className = "workflowx-assembler-primary";
  footer.append(error, cancel, save);
  form.append(header, content, footer);
  dialog.append(form);
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener("close", () => {
    if (openDialogs.get(node) === dialog) openDialogs.delete(node);
    dialog.remove();
  }, { once: true });

  function render() {
    controls.replaceChildren();
    bindingList.replaceChildren();
    const preset = select(Object.entries(REFERENCE_PRESETS).map(([key, item]) => [key, item.label]), draft.preset, "Choose a preset");
    const receivers = nodes.filter((candidate) => imageSockets(candidate, draft.preset).length);
    const receiver = select(receivers.map((item) => [String(item.id), nodeLabel(item)]), draft.receiver, "None · text bindings only");
    const destinations = nodes.filter((candidate) => promptInputs(candidate).length);
    const destination = select(destinations.map((item) => [String(item.id), nodeLabel(item)]), draft.destination, "None · use resolved_prompt output");
    const socket = select(promptInputs(findNode(nodes, draft.destination)).map((name) => [name, name]), draft.promptInput, "Choose a text input");
    field(controls, "Model preset", preset, "Controls image-reference wording. Custom follows the receiver's displayed image socket order.", "MiniMax H3 produces <Picture 2>");
    field(controls, "Image receiver", receiver, "Select the node that receives the images. Leave blank for descriptive text bindings.", "MiniMax H3 Image Conditioning or Set Reference Multi Latent");
    field(controls, "Prompt destination (optional)", destination, "Leave blank when wiring resolved_prompt. Set this only for substitution after an enhancer or switch.", "MiniMax H3 Image Conditioning after a prompt enhancer");
    field(controls, "Prompt input", socket, "Select the destination’s text input where the final substitutions should happen.", "prompt for MiniMax, text for CLIP Text Encode");
    socket.disabled = !draft.destination;
    if (draft.preset === "custom") {
      const wording = textInput(draft.wording, "image {n}");
      field(controls, "Reference wording", wording, "Use {n} for the active image number and {role} for the role description.", "@Image{n} → @Image2, or the {role} → the body sheet");
      wording.oninput = () => { draft.wording = wording.value; };
    }
    preset.onchange = () => { draft.preset = preset.value; render(); };
    receiver.onchange = () => {
      if (draft.receiver !== receiver.value) {
        for (const binding of [...selected, ...globals]) delete binding.socket;
      }
      draft.receiver = receiver.value;
      render();
    };
    destination.onchange = () => {
      draft.destination = destination.value;
      const options = promptInputs(findNode(nodes, draft.destination));
      draft.promptInput = options.includes("prompt") ? "prompt" : options[0] ?? "";
      render();
    };
    socket.onchange = () => { draft.promptInput = socket.value; };

    const refNode = findNode(nodes, draft.receiver);
    const refSockets = imageSockets(refNode, draft.preset);
    const muteTargets = nodes.filter((item) => item !== refNode && String(item.id) !== draft.destination);
    function referenceFields(binding, global) {
      const role = textInput(binding.token, "<BODY_REF>");
      const description = textInput(binding.description, "body reference sheet");
      const image = select(refSockets.map((name) => [name, name]), binding.socket, "None · text binding");
      image.disabled = !refSockets.length;
      const target = select(muteTargets.map((item) => [String(item.id), nodeLabel(item)]), binding.target, global ? "None · socket switch only" : "None · section switch only");
      const required = document.createElement("input");
      required.type = "checkbox";
      required.checked = Boolean(binding.required);
      const fields = document.createElement("div");
      fields.className = "workflowx-assembler-fields";
      field(fields, "Role token", role, "Enter the exact case-sensitive placeholder used in your prompt.", "<BODY_REF>");
      field(fields, "Image socket", image, "Select the socket receiving this image. Required for numbered references.", "images.image_4 for the body sheet");
      field(fields, "Mute target", target, global ? "Optional. Select a node to mute its branch, or leave blank to toggle only this receiver socket." : "Select the upstream node that controls this image branch. Required with an image socket.", "body resize node feeding images.image_4");
      field(fields, "Role description", description, "Used by wording presets that contain {role}. Leave blank to derive it from the role token.", "the front, side, and rear body sheet");
      field(fields, "Required edit base", required, "Queue only when this image is enabled and is the first active reference.");
      role.oninput = () => { binding.token = role.value.trim(); };
      description.oninput = () => { binding.description = description.value; };
      target.onchange = () => { binding.target = target.value; if (global) render(); };
      required.onchange = () => { binding.required = required.checked; };
      image.onchange = () => {
        binding.socket = image.value;
        const index = refNode?.inputs.findIndex(({ name }) => name === image.value) ?? -1;
        const link = index < 0 ? null : refNode.getInputLink?.(index);
        const source = link && findNode(muteTargets, String(link.origin_id));
        if (!global && !binding.target && source) {
          binding.target = String(source.id);
          target.value = binding.target;
        }
      };
      if (global) {
        const visible = document.createElement("input");
        visible.type = "checkbox";
        visible.checked = binding.showOnNode !== false;
        visible.onchange = () => { binding.showOnNode = visible.checked; };
        field(fields, "Show on node", visible, "Show this reference switch on the assembler.");
        const enabled = document.createElement("input");
        enabled.type = "checkbox";
        const muteNode = findNode(nodes, binding.target);
        enabled.checked = muteNode ? (pendingModes.get(muteNode) ?? muteNode.mode) !== 2 : binding.enabled !== false;
        enabled.onchange = () => {
          if (muteNode) pendingModes.set(muteNode, enabled.checked ? 0 : 2);
          else binding.enabled = enabled.checked;
        };
        field(fields, "Reference enabled", enabled, "Enable this reference independently of the text blocks.");
      }
      fields.classList.add("workflowx-assembler-reference");
      fields.append(button("Remove reference", () => {
        const entries = global ? globals : selected;
        entries.splice(entries.indexOf(binding), 1);
        render();
      }));
      return fields;
    }
    globalList.replaceChildren(...globals.map(binding => referenceFields(binding, true)));
    globalList.append(button("+ Add global reference", () => { globals.push({}); render(); }));
    if (!rows.length && !selected.length) {
      const message = document.createElement("p");
      message.textContent = "Connect a prompt section to add its reference binding.";
      bindingList.append(message);
    }
    const availableRows = [...rows];
    for (const section of new Set(selected.map(({ section }) => section))) {
      if (!rows.some(({ name }) => name === section)) availableRows.push({ name: section, title: "Disconnected section" });
    }
    for (const row of availableRows) {
      const section = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = `${row.title} · ${row.name}`;
      section.append(legend);
      bindingList.append(section);
      for (const binding of selected.filter((item) => item.section === row.name)) {
        section.append(referenceFields(binding, false));
      }
      if (rows.includes(row)) {
        section.append(button("+ Add reference", () => {
          selected.push({ section: row.name });
          render();
          const added = bindingList.children[availableRows.indexOf(row)];
          added.querySelector(".workflowx-assembler-reference:last-of-type input")?.focus();
        }));
      }
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    const bindings = [...selected, ...globals];
    const refSockets = imageSockets(findNode(nodes, draft.receiver), draft.preset);
    const destinationSockets = promptInputs(findNode(nodes, draft.destination));
    const sectionNames = new Set(rows.map(({ name }) => name));
    const numbered = referenceWording(draft).includes("{n}");
    error.textContent = "";
    const sectionRules = rules.filter(({ find, replace, alias }) => find.trim() || replace.trim() || alias?.trim());
    if (sectionRules.some(({ find }) => !find.trim()) || new Set(sectionRules.map(({ find }) => find)).size !== sectionRules.length) {
      showView("bindings");
      error.textContent = "Enter a unique Find phrase for each replacement pair.";
      return;
    }
    const aliases = sectionRules.map(({ alias }) => alias).filter(Boolean);
    if (new Set(aliases).size !== aliases.length || sectionRules.some(({ find }) => aliases.includes(find))) {
      showView("bindings");
      error.textContent = "Each alias must be unique and different from the Find values.";
      return;
    }
    const prefixesToSave = autoAdd.filter(({ section, text }) => section || text);
    if (prefixesToSave.some(({ section, text }) => !sectionNames.has(section) || !text)
      || new Set(prefixesToSave.map(({ section }) => section)).size !== prefixesToSave.length) {
      showView("autoAdd");
      error.textContent = "Choose a different connected block for each prefix and enter its text.";
      return;
    }
    const externalKeys = externals.map(entry => entry.key).filter(key => key !== "");
    if (externalKeys.some(key => !key.trim()) || new Set(externalKeys).size !== externalKeys.length) {
      showView("externals");
      error.textContent = "Enter a unique key for each external.";
      return;
    }
    const expandersToSave = expanders.filter(({ key, value }) => key || value);
    if (expandersToSave.some(({ key }) => !key.trim())
      || new Set(expandersToSave.map(({ key }) => key)).size !== expandersToSave.length) {
      showView("expanders");
      error.textContent = "Enter a unique key for each expander.";
      return;
    }
    if (bindings.length) {
      if (!REFERENCE_PRESETS[draft.preset] || (numbered && !refSockets.length)) {
        showView("references");
        error.textContent = "Choose a model preset and select an image receiver for numbered references.";
        return;
      }
      if (draft.destination && !destinationSockets.includes(draft.promptInput)) {
        showView("references");
        error.textContent = "Choose a text input for the optional prompt destination.";
        return;
      }
      const tokens = new Set();
      for (const binding of bindings) {
        const { section, token, socket, target, required } = binding;
        const global = globals.includes(binding);
        if (token && tokens.has(token)) {
          showView(global ? "globalRefs" : "references");
          error.textContent = `Duplicate role token ${token}. Each tag can appear only once across block and global reference bindings.`;
          return;
        }
        tokens.add(token);
        if ((!global && !sectionNames.has(section)) || !validRoleToken(token)
          || (global && !socket && !target) || ((numbered || required) && !socket)
          || (socket && (!refSockets.includes(socket) || (!global && !target)))
          || (target && (!findNode(nodes, target) || target === draft.receiver || target === draft.destination))) {
          showView(global ? "globalRefs" : "references");
          error.textContent = global
            ? "Choose a valid role token and image socket or mute target. Numbered references and required bases need an image socket."
            : "Every binding needs a connected section and role token. Numbered references and required bases need an image socket and mute target.";
          return;
        }
      }
      const sockets = bindings.map(({ socket }) => socket).filter(Boolean);
      if (new Set(sockets).size !== sockets.length) {
        showView("references");
        error.textContent = "Each image socket can be bound only once across block and global references.";
        return;
      }
    }
    changeAssemblerGraph(node, canvas, () => {
      node.properties[REFERENCE_SETTINGS] = {
        ...draft, externalKeys, bindings: selected, globalBindings: globals, sectionRules, autoAdd: prefixesToSave, expanders: expandersToSave,
      };
      for (const [target, mode] of pendingModes) {
        if (!globals.some(binding => binding.target === String(target.id))) continue;
        if (target.changeMode) target.changeMode(mode);
        else target.mode = mode;
      }
      syncExternalFields(node.graph);
    });
    dialog.close();
  };
  render();
  document.body.append(dialog);
  try {
    dialog.showModal();
    openDialogs.set(node, dialog);
  } catch (error) {
    dialog.remove();
    throw error;
  }
}
