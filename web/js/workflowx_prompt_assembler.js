import { openPresetPicker } from "./workflowx_preset_picker.mjs";
import { EXTERNALS_NODE, PRESETS_NODE, registerExternalNode, syncExternalFields } from "./workflowx_externals.mjs";
import { app } from "../../scripts/app.js";
import { installAutogrowLayoutHooks } from "./workflowx_autogrow_layout.mjs";
import { ADVANCED_ASSEMBLER, REFERENCE_SETTINGS } from "./workflowx_assembler_references.mjs";
import { changeAssemblerGraph, openAssemblerSettings } from "./workflowx_assembler_settings.mjs";

const TYPE = "WorkflowXPromptAssemblerX";
const DISABLED_LINKS = "workflowx_prompt_disabled_links";
const PROMPT_NAME = /^prompts\.(prompt_\d+)$/;

function promptRows(node) {
  const disabled = new Set(node.properties[DISABLED_LINKS] ?? []);
  const settings = node.properties[REFERENCE_SETTINGS];
  const order = new Map(settings?.order?.map((name, index) => [name, index]));
  const rows = node.inputs.flatMap((input, slot) => {
    const match = PROMPT_NAME.exec(input.name);
    if (!match || input.link == null) return [];
    const link = String(input.link);
    const bindings = settings?.bindings?.filter((binding) => binding.section === match[1]) ?? [];
    const targets = new Map();
    for (const { target } of bindings) {
      if (target) targets.set(target, node.graph?.getNodeById(target)
        ?? node.graph?.nodes?.find((candidate) => String(candidate.id) === target));
    }
    const connection = node.getInputLink(slot);
    const source = connection && node.graph?.getNodeById(connection.origin_id);
    const port = !source && connection ? node.graph?.inputs?.[connection.origin_slot] : null;
    const title = source?.title || source?.constructor?.title || port?.label || port?.name || "Connected input";
    const linked = [...targets.values()];
    const checked = linked.length ? linked.some((target) => target && target.mode !== 2) : !disabled.has(link);
    const locked = linked.some((target) => !target) || (checked && bindings.some((binding) => binding.required));
    return [{ name: match[1], link, checked, locked, bindings, targets, title }];
  });
  const rank = (row) => order.get(row.name) ?? order.size;
  return rows.sort((a, b) => rank(a) - rank(b));
}

function storeToggle(node, name, checked) {
  const rows = promptRows(node);
  const row = rows.find((entry) => entry.name === name);
  if (!node.graph || !row || row.locked || row.checked === checked) return;
  if (row.targets.size) {
    changeAssemblerGraph(node, app.canvas, () => {
      const mode = checked ? 0 : 2;
      for (const target of row.targets.values()) {
        if (target.changeMode) target.changeMode(mode);
        else target.mode = mode;
      }
    });
    return;
  }
  const graph = node.graph.rootGraph ?? node.graph;
  const canvas = app.canvas;
  graph.beforeChange?.();
  canvas?.emitBeforeChange?.();
  try {
    node.properties[DISABLED_LINKS] = rows
      .filter((entry) => !(entry === row ? checked : entry.checked))
      .map((entry) => entry.link);
  } finally {
    graph.afterChange?.();
    canvas?.emitAfterChange?.();
    graph.setDirtyCanvas?.(true, true);
  }
}

function installStyles() {
  if (document.getElementById("workflowx-prompt-assembler-style")) return;
  const style = document.createElement("style");
  style.id = "workflowx-prompt-assembler-style";
  style.textContent = `
    .workflowx-external-fields { --wx-text:var(--input-text,#ddd); --wx-base:var(--comfy-input-bg,#29292d);
      --wx-accent:color-mix(in srgb,var(--wx-text) 55%,#789fe0);
      box-sizing:border-box; height:100%; overflow:auto; padding:2px; color:var(--wx-text);
      font:12px/1.4 system-ui,sans-serif; }
    .wx-external-row { display:grid; grid-template-columns:minmax(0,1fr); padding:2px 5px 1px;
      border:1px solid color-mix(in srgb,var(--wx-text) 16%,var(--wx-base)); border-radius:6px;
      background:color-mix(in srgb,var(--wx-base) 96%,var(--wx-text)); }
    .wx-external-row + .wx-external-row { margin-top:3px; }
    .wx-external-row:hover { border-color:color-mix(in srgb,var(--wx-text) 38%,var(--wx-base)); }
    .wx-external-row:focus-within { border-color:var(--wx-accent); box-shadow:inset 2px 0 var(--wx-accent); }
    .wx-external-row label { grid-area:1/1; padding-inline:2px; color:var(--wx-accent);
      font:600 10px/12px ui-monospace,monospace; overflow-wrap:anywhere; cursor:text; }
    .wx-external-row textarea { grid-area:2/1; box-sizing:border-box; width:100%; min-width:0;
      height:21px; min-height:21px; resize:vertical; padding:1px 2px; border:0; border-radius:2px;
      background:transparent; color:inherit; font:12px/16px system-ui,sans-serif; }
    .wx-external-row textarea:focus { outline:none; }
    .wx-external-preset-heading { display:flex; align-items:center; gap:2px; }
    .wx-external-preset-heading label { min-width:0; }
    .wx-external-preset-heading button { flex:none; display:grid; place-items:center; width:14px; height:12px;
      border:0; border-radius:2px; padding:0; cursor:pointer; color:var(--wx-accent);
      background:transparent; font:10px/12px sans-serif; }
    .wx-external-preset-row button:hover, .wx-external-preset-row button:focus-visible {
      color:var(--wx-accent); background:color-mix(in srgb,var(--wx-accent) 18%,transparent); }
    .workflowx-preset-dialog { --wx-ink:var(--input-text,#ebeaf0); --wx-surface:var(--comfy-menu-bg,#24262a);
      --wx-line:color-mix(in srgb,var(--wx-ink) 18%,var(--wx-surface)); --wx-accent:var(--p-primary-color,#91b8ed);
      box-sizing:border-box; width:min(820px,94vw); max-height:86vh; overflow:auto; padding:0;
      border:1px solid var(--wx-line); border-radius:14px; box-shadow:0 18px 70px #0006;
      background:var(--wx-surface); color:var(--wx-ink); font:13px/1.45 system-ui,sans-serif; }
    .workflowx-preset-dialog::backdrop { background:#090c1280; backdrop-filter:blur(3px); }
    .workflowx-preset-dialog header { display:flex; align-items:center; justify-content:space-between;
      padding:14px 20px; border-bottom:1px solid var(--wx-line); }
    .workflowx-preset-dialog h2 { margin:0; font:600 18px/1.3 system-ui,sans-serif; overflow-wrap:anywhere; }
    .workflowx-preset-dialog h3 { margin:0 0 12px; }
    .workflowx-preset-dialog section { padding:16px 20px 20px; }
    .workflowx-preset-dialog label { display:grid; gap:4px; margin:8px 0; min-width:0; }
    .workflowx-preset-dialog label > span { font-size:12px; font-weight:600; }
    .workflowx-preset-dialog :is(input,textarea,select,button) { font:inherit; color:inherit; min-width:0;
      background:var(--comfy-input-bg,#333); border:1px solid var(--wx-line); padding:6px 9px; border-radius:7px; }
    .workflowx-preset-dialog button { cursor:pointer; }
    .workflowx-preset-dialog button:hover { border-color:var(--wx-accent); }
    .workflowx-preset-dialog :focus-visible { outline:2px solid var(--wx-accent); outline-offset:1px; }
    .workflowx-preset-dialog [role=alert] { color:var(--error-text,#ffac99); margin:8px 20px; }
    .workflowx-preset-dialog [role=alert]:empty { display:none; }
    .wx-preset-bar,.wx-preset-actions,.wx-card-tools { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .wx-preset-bar { align-items:end; gap:10px; }
    .wx-preset-bar label { flex:1; min-width:min(150px,100%); margin:0; }
    .wx-preset-bar select { width:100%; }
    .wx-preset-actions { margin:12px 0; }
    .wx-preset-actions > button:first-child { background:color-mix(in srgb,var(--wx-accent) 20%,var(--wx-surface)); }
    .wx-preset-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr)); gap:9px; }
    .wx-preset-card { display:flex; flex-direction:column; min-width:0; border:1px solid var(--wx-line);
      background:color-mix(in srgb,var(--wx-ink) 4%,var(--wx-surface)); border-radius:9px; }
    .wx-preset-card:has([aria-pressed=true]) { border-color:var(--wx-accent); }
    .wx-preset-card > button { flex:1; display:grid; align-content:start; gap:5px; padding:12px; text-align:left;
      overflow-wrap:anywhere; background:transparent; border:0; }
    .wx-preset-card > button:hover { background:color-mix(in srgb,var(--wx-accent) 9%,transparent); }
    .wx-preset-card small { font-size:12px; overflow:hidden; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; }
    .wx-card-tools { padding:4px 8px; border-top:1px solid var(--wx-line); }
    .wx-card-tools button { font-size:11px; background:transparent; padding:3px 6px; border:1px solid transparent; }
    .wx-preset-thumb img { width:100%; height:92px; object-fit:contain; border-radius:5px; }
    .wx-preset-preview { max-width:160px; max-height:120px; }
    .workflowx-assembler-switches { box-sizing:border-box; contain:size; height:100%; min-height:32px;
      overflow:auto; padding:2px 5px; color:var(--input-text, #ddd); font:12px sans-serif; }
    .workflowx-global-refs:not([hidden]) { margin-top:5px; padding-top:4px; border-top:1px solid #575b62; }
    .workflowx-assembler-row { display:flex; align-items:center; gap:4px; }
    .workflowx-assembler-row label { flex:1; min-width:0; }
    .workflowx-assembler-grip { flex:none; cursor:grab; touch-action:none; background:none; color:inherit;
      font:18px/1 sans-serif; border:0; padding:3px 5px; opacity:.7; }
    .workflowx-assembler-grip:hover { opacity:1; }
    .workflowx-assembler-row.moving { background:#3976bb55; }
    .workflowx-assembler-row.moving button { cursor:grabbing; }
    .workflowx-assembler-reference { border-top:1px solid #484e58; padding:10px 0; }
    .workflowx-assembler-reference > button { justify-self:end; align-self:start; }
    .workflowx-assembler-switches label { display:flex; align-items:center; justify-content:space-between;
      gap:5px; min-height:27px; }
    .workflowx-assembler-switches label span { min-width:0; overflow:hidden; text-overflow:ellipsis;
      white-space:nowrap; }
    .workflowx-assembler-switches input { appearance:none; flex:none; width:28px; height:16px; margin:0;
      border-radius:10px; border:1px solid #888; background:var(--comfy-input-bg, #333);
      display:grid; align-items:center; padding:2px; cursor:pointer; }
    .workflowx-assembler-switches input::before { content:""; width:10px; height:10px;
      border-radius:50%; background:currentColor; }
    .workflowx-assembler-switches input:checked { justify-items:end; background:#39744c; color:#fff; }
    .workflowx-assembler-switches input:disabled { opacity:.45; cursor:default; }
    .workflowx-assembler-settings-button { display:block; width:100%; min-height:24px; margin:2px 0;
      border:1px solid var(--border-color, #777); border-radius:4px; cursor:pointer;
      background:var(--comfy-input-bg, #333); color:inherit; font:inherit; }
    .workflowx-assembler-settings { box-sizing:border-box; width:min(880px, 94vw); max-height:88vh; padding:0;
      overflow:hidden; background:#202226; color:#edf0f4; color-scheme:dark;
      border:1px solid #484e58; border-radius:14px; box-shadow:0 24px 70px #0008; font:13px/1.45 system-ui,sans-serif; }
    .workflowx-assembler-settings::backdrop { background:#0008; }
    .workflowx-assembler-settings form { display:flex; flex-direction:column; max-height:87vh; margin:0; }
    .workflowx-assembler-settings header { padding:20px 24px 0; border-bottom:1px solid #3c414b; }
    .workflowx-assembler-settings h2 { margin:0; font-size:22px; }
    .workflowx-assembler-settings h3 { margin:0; font-size:15px; }
    .workflowx-assembler-settings p { color:#b8beca; margin:4px 0 12px; }
    .workflowx-assembler-tabs { display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
    .workflowx-assembler-tabs button { border:none!important; border-bottom:2px solid transparent!important;
      border-radius:0!important; padding:9px 12px!important; background:transparent!important; }
    .workflowx-assembler-tabs button[aria-pressed="true"] { border-bottom-color:#93b6ff!important; color:#b0caff; }
    .workflowx-assembler-content { overflow:auto; overscroll-behavior:contain; min-height:140px; padding:16px 24px; }
    .workflowx-assembler-panel { background:#282b31; border:1px solid #3c414b; border-radius:10px; padding:14px; margin-bottom:12px; }
    .workflowx-assembler-settings fieldset { min-width:0; margin:10px 0 0; border:1px solid #484e58; border-radius:8px; padding:8px 12px; }
    .workflowx-assembler-settings legend { padding:0 5px; font-weight:600; }
    .workflowx-assembler-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px 14px; }
    .workflowx-assembler-settings label { display:grid; align-content:start; grid-template-columns:minmax(0,1fr);
      gap:4px; padding:2px 0; }
    .workflowx-assembler-settings label span { font-weight:600; }
    .workflowx-assembler-settings small { color:#b8beca; overflow-wrap:anywhere; }
    .workflowx-assembler-settings label:has(input[type="checkbox"]) { display:flex; align-items:center; gap:8px; }
    .workflowx-assembler-settings select, .workflowx-assembler-settings input[type="text"], .workflowx-assembler-settings textarea,
    .workflowx-assembler-settings button {
      min-width:0; padding:7px 9px; border:1px solid #565d68; border-radius:6px; background:#212429; color:inherit; font:inherit; }
    .workflowx-assembler-settings button { cursor:pointer; white-space:nowrap; }
    .workflowx-assembler-settings button:hover { background:#373e49; }
    .workflowx-assembler-settings :is(button,input,select,textarea):focus-visible { outline:2px solid #a5c2ff; outline-offset:2px; }
    .workflowx-assembler-settings textarea { resize:vertical; }
    .workflowx-assembler-settings :disabled { opacity:.55; cursor:default; }
    .workflowx-assembler-toolbar { display:flex; flex-wrap:wrap; gap:8px; margin:8px 0 12px; }
    .workflowx-assembler-rule { grid-template-columns:repeat(3,minmax(0,1fr)) auto;
      align-items:start; border-top:1px solid #3c414b; padding:12px 0 4px; }
    .workflowx-assembler-rule > button { align-self:start; margin-top:23px; }
    .workflowx-assembler-text-row { grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto; }
    .workflowx-assembler-settings .workflowx-assembler-rule-preview { grid-column:1/-1; margin:0; color:#b0caff; }
    .workflowx-assembler-settings footer { display:flex; align-items:center; justify-content:flex-end; gap:8px;
      padding:12px 24px; border-top:1px solid #3c414b; }
    .workflowx-assembler-settings .workflowx-assembler-primary { background:#a5c2ff; border-color:#a5c2ff; color:#152440; font-weight:650; }
    .workflowx-assembler-settings .workflowx-assembler-primary:hover { background:#c1d5ff; }
    .workflowx-assembler-settings [role="alert"] { margin:0 auto 0 0; color:#ffb5ab; }
    @media (max-width:600px) {
      .workflowx-assembler-settings :is(header,footer,.workflowx-assembler-content) { padding-left:12px; padding-right:12px; }
      .workflowx-assembler-fields { grid-template-columns:minmax(0,1fr); }
      .workflowx-assembler-rule > button { justify-self:start; margin-top:0; }
    }
  `;
  document.head.append(style);
}

function attachPromptSwitches(node, advanced) {
  const backing = node.widgets?.find((widget) => widget.name === "disabled_slots");
  if (!backing) return;
  backing.hidden = true;
  backing.serialize = false;
  backing.serializeValue = () => JSON.stringify(promptRows(node).filter(({ checked }) => !checked).map(({ name }) => name));
  if (advanced) {
    for (const name of ["reference_map", "reference_bindings", "section_rules", "text_options"]) {
      const widget = node.widgets?.find((item) => item.name === name);
      if (widget) {
        widget.hidden = true;
        widget.serialize = false;
      }
    }
  }

  installStyles();
  const list = document.createElement("div");
  list.className = "workflowx-assembler-switches";
  const switchRows = document.createElement("div");
  const globalRows = document.createElement("div");
  globalRows.className = "workflowx-global-refs";
  globalRows.setAttribute("role", "group");
  globalRows.setAttribute("aria-label", "Global references");
  if (advanced) {
    const settings = document.createElement("button");
    settings.type = "button";
    settings.className = "workflowx-assembler-settings-button";
    settings.textContent = "Reference Settings";
    settings.title = "Add image references, prefixes and text replacements. Drag the handles below to change the prompt order.";
    settings.addEventListener("click", () => openAssemblerSettings(node, app.canvas, promptRows(node)));
    list.append(settings);
  }
  list.append(switchRows);
  if (advanced) list.append(globalRows);
  for (const event of ["pointerdown", "pointerup", "click", "wheel"]) {
    list.addEventListener(event, (e) => e.stopPropagation());
  }
  list.addEventListener("keydown", (event) => {
    if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
  });
  node.addDOMWidget("workflowx_prompt_switches", "custom", list, {
    serialize: false,
    hideOnZoom: false,
    margin: 8,
    getMinHeight: () => advanced ? 62 : 48,
  });
  node.setSize(node.computeSize());

  const labels = new Map();
  let moving = null;
  function saveOrder() {
    const order = Array.from(switchRows.children, (item) => item.dataset.name);
    const current = promptRows(node);
    if (order.every((name, index) => name === current[index]?.name)) return;
    changeAssemblerGraph(node, app.canvas, () => {
      node.properties[REFERENCE_SETTINGS] = { ...node.properties[REFERENCE_SETTINGS], order };
    });
  }

  function dragHandle(item) {
    const grip = document.createElement("button");
    grip.type = "button";
    grip.className = "workflowx-assembler-grip";
    grip.textContent = "⠿";
    grip.title = "Drag to change the prompt order, or use the up and down arrow keys.";
    grip.onpointerdown = (event) => {
      if (event.button !== 0 || moving) return;
      event.preventDefault();
      grip.setPointerCapture(event.pointerId);
      moving = item;
      item.classList.add("moving");
    };
    grip.onpointermove = (event) => {
      if (moving !== item || !grip.hasPointerCapture(event.pointerId)) return;
      event.stopPropagation();
      const y = event.clientY;
      const bounds = list.getBoundingClientRect();
      if (y < bounds.top + 16) list.scrollTop -= 12;
      if (y > bounds.bottom - 16) list.scrollTop += 12;
      // Move siblings so the captured handle stays attached during the drag.
      const middle = (row) => {
        const rect = row.getBoundingClientRect();
        return rect.top + rect.height / 2;
      };
      while (item.previousElementSibling && y < middle(item.previousElementSibling)) {
        switchRows.insertBefore(item.previousElementSibling, item.nextSibling);
      }
      while (item.nextElementSibling && y > middle(item.nextElementSibling)) {
        switchRows.insertBefore(item.nextElementSibling, item);
      }
    };
    function finish(event) {
      if (moving !== item) return;
      moving = null;
      item.classList.remove("moving");
      if (event.type === "pointerup") saveOrder();
      refresh();
    }
    grip.onpointerup = grip.onlostpointercapture = grip.onpointercancel = finish;
    grip.onkeydown = (event) => {
      if (moving || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      const up = event.key === "ArrowUp";
      const sibling = up ? item.previousElementSibling : item.nextElementSibling;
      if (!sibling) return;
      switchRows.insertBefore(sibling, up ? item.nextSibling : item);
      saveOrder();
      item.scrollIntoView({ block: "nearest" });
    };
    return grip;
  }

  function refreshGlobalRows() {
    const bindings = node.properties[REFERENCE_SETTINGS]?.globalBindings ?? [];
    const visible = bindings.filter(binding => binding.showOnNode !== false);
    globalRows.hidden = !visible.length;
    while (globalRows.children.length > visible.length) globalRows.lastElementChild.remove();
    for (const [index, binding] of visible.entries()) {
      let label = globalRows.children[index];
      if (!label) {
        label = document.createElement("label");
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.setAttribute("role", "switch");
        toggle.onchange = () => {
          const settings = node.properties[REFERENCE_SETTINGS];
          const current = settings.globalBindings.find(item => item.token === label.dataset.token);
          if (!current) return;
          changeAssemblerGraph(node, app.canvas, () => {
            if (current.target) {
              const target = node.graph.getNodeById(current.target);
              if (!target) return;
              const mode = toggle.checked ? 0 : 2;
              if (target.changeMode) target.changeMode(mode);
              else target.mode = mode;
            } else {
              node.properties[REFERENCE_SETTINGS] = {
                ...settings,
                globalBindings: settings.globalBindings.map(item => item.token === current.token
                  ? { ...item, enabled: toggle.checked } : item),
              };
            }
          });
          refresh();
        };
        label.append(document.createElement("span"), toggle);
        globalRows.append(label);
      }
      label.dataset.token = binding.token;
      label.firstElementChild.textContent = binding.token;
      const target = binding.target && node.graph.getNodeById(binding.target);
      label.title = ["Global reference", binding.socket, target?.title || target?.type].filter(Boolean).join(" · ");
      const toggle = label.lastElementChild;
      toggle.checked = binding.target ? Boolean(target && target.mode !== 2) : binding.enabled !== false;
      toggle.disabled = Boolean((binding.target && !target) || (binding.required && toggle.checked));
    }
  }

  function refresh() {
    if (!node.graph || moving) return;
    if (advanced) refreshGlobalRows();
    const rows = promptRows(node);
    const names = new Set(rows.map(({ name }) => name));
    for (const [name, item] of labels) {
      if (names.has(name)) continue;
      item.remove();
      labels.delete(name);
    }
    rows.forEach((row, index) => {
      let item = labels.get(row.name);
      if (!item) {
        item = document.createElement("div");
        item.className = "workflowx-assembler-row";
        item.dataset.name = row.name;
        if (advanced) item.append(dragHandle(item));
        const label = document.createElement("label");
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.setAttribute("role", "switch");
        toggle.addEventListener("change", () => {
          storeToggle(node, row.name, toggle.checked);
          refresh();
        });
        label.append(document.createElement("span"), toggle);
        item.append(label);
        labels.set(row.name, item);
      }
      if (switchRows.children[index] !== item) switchRows.insertBefore(item, switchRows.children[index] ?? null);
      if (advanced) item.firstElementChild.setAttribute("aria-label", `Move ${row.title}`);
      const label = item.lastElementChild;
      const caption = label.firstElementChild;
      caption.textContent = row.title;
      const details = row.bindings.map(({ token, target }) => {
        const title = target ? row.targets.get(target)?.title || "Missing mute target" : "Text binding";
        return `${token} · ${title}`;
      });
      caption.title = [row.title, ...details].join("\n");
      label.lastElementChild.checked = row.checked;
      label.lastElementChild.disabled = row.locked;
    });
  }

  let timer;
  const added = node.onAdded;
  node.onAdded = function () {
    const result = added?.apply(this, arguments);
    if (advanced) setTimeout(() => { if (this.graph) syncExternalFields(this.graph); }, 0);
    timer = setInterval(refresh, 150);
    return result;
  };
  const removed = node.onRemoved;
  node.onRemoved = function () {
    const graph = this.graph;
    if (advanced && graph) setTimeout(() => syncExternalFields(graph), 0);
    clearInterval(timer);
    return removed?.apply(this, arguments);
  };
  const serialized = node.onSerialize;
  node.onSerialize = function (data) {
    serialized?.apply(this, arguments);
    if (!this.graph || !data.properties) return;
    const disabled = promptRows(this).filter(({ checked }) => !checked).map(({ link }) => link);
    if (disabled.length) data.properties[DISABLED_LINKS] = disabled;
    else delete data.properties[DISABLED_LINKS];
  };
}

app.registerExtension({
  name: "WorkflowX.PromptAssemblerX",
  beforeRegisterVueAppNodeDefs(defs) {
    for (const def of defs) {
      if (def.name !== EXTERNALS_NODE && def.name !== PRESETS_NODE) continue;
      def.display_name = LiteGraph.registered_node_types[def.name].title;
      def.description = def.name === PRESETS_NODE
        ? "Select and edit preset values for a paired Prompt AssemblerX Advanced."
        : "Enter external values for a paired Prompt AssemblerX Advanced.";
    }
  },
  registerCustomNodes() {
    installStyles();
    registerExternalNode((node, change) => changeAssemblerGraph(node, app.canvas, change), openPresetPicker);
  },
  beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name === TYPE || nodeData.name === ADVANCED_ASSEMBLER) installAutogrowLayoutHooks(nodeType.prototype);
  },
  nodeCreated(node) {
    const advanced = node.type === ADVANCED_ASSEMBLER || node.comfyClass === ADVANCED_ASSEMBLER;
    if (advanced || node.type === TYPE || node.comfyClass === TYPE) attachPromptSwitches(node, advanced);
  },
});
