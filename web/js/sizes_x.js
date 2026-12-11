import { app } from "../../scripts/app.js";
import { BRAND, MP_OPTIONS, activeGroup, dimensions, effectiveRow, orientedRatio, readState,
  rowLabel, setRatioMP, validMP } from "./sizes_x_state.mjs";
import { button, element, openSettings } from "./sizes_x_settings.mjs";

const CLASS = "WorkflowX_SizesX";
const MIN_WIDTH = 150;
const INITIAL_WIDTH = 200;
const widgetNodes = new WeakMap();

// Nodes 2.0 applies a global width floor in its corner-drag handler. Use the
// same handles for Sizes X, writing geometry through LiteGraph's public API.
document.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.isPrimary) return;
  const handle = event.target.closest?.("[data-corner]");
  const frame = handle?.closest(".lg-node");
  const node = frame && widgetNodes.get(frame.querySelector(".wx-sizes"));
  if (!node || node.flags?.pinned || node.flags?.collapsed || app.canvas?.read_only) return;
  const rect = frame.getBoundingClientRect();
  const scale = app.canvas.ds.scale;
  const width = node.size[0], height = node.size[1];
  const visibleHeight = rect.height / scale - (globalThis.LiteGraph?.NODE_TITLE_HEIGHT ?? 30);
  const x = node.pos[0], y = node.pos[1];
  const west = handle.dataset.corner.includes("W"), north = handle.dataset.corner.includes("N");
  const startX = event.clientX, startY = event.clientY;
  const minHeight = node.computeSize()[1];
  event.preventDefault();
  event.stopPropagation();
  handle.setPointerCapture(event.pointerId);
  node.graph?.beforeChange?.();
  function move(e) {
    if (e.pointerId !== event.pointerId) return;
    const dx = (e.clientX - startX) / scale, dy = (e.clientY - startY) / scale;
    const w = Math.max(MIN_WIDTH, Math.round(width + (west ? -dx : dx)));
    // Vue's intrinsic content may initially exceed its stored logical height.
    const h = dy === 0 ? height : Math.max(minHeight, Math.round(visibleHeight + (north ? -dy : dy)));
    if (west || north) node.pos = [west ? x + width - w : x, north && dy !== 0 ? y + visibleHeight - h : y];
    node.setSize([w, h]);
    node.setDirtyCanvas(true, true);
  }
  function finish(e) {
    if (e.pointerId !== event.pointerId) return;
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("lostpointercapture", finish);
    node.graph?.afterChange?.();
  }
  handle.addEventListener("pointermove", move);
  handle.addEventListener("lostpointercapture", finish);
}, true);
const ACCENT = "WorkflowX.SizesX.Accent";
const stylesheet = document.createElement("link");
stylesheet.rel = "stylesheet";
stylesheet.href = new URL("./sizes_x.css", import.meta.url).href;
document.head.append(stylesheet);

function attach(node) {
  const backing = node.widgets.find(w => w.name === "state");
  if (!backing || node.wxSizes) return;
  backing.hidden = true;
  backing.type = "hidden";
  backing.options = { ...backing.options, hidden: true };
  backing.computeSize = () => [0, -4];
  backing.computeLayoutSize = () => ({ minHeight: 0, maxHeight: 0, minWidth: 0 });
  let state = readState(backing.value);
  let panel;
  const root = element("div");
  root.className = "wx-sizes";
  widgetNodes.set(root, node);
  // Reserve room for the toolbar, one visible size and the batch control.
  // LiteGraph owns node.size and serializes manual resizes with the workflow.
  const minHeight = 124;
  const widget = node.addDOMWidget("workflowx_sizes_ui", "custom", root, {
    serialize: false, hideOnZoom: false, getMinHeight: () => minHeight, margin: 8,
  });
  widget.computeLayoutSize = () => ({ minHeight, minWidth: MIN_WIDTH });
  // Classic clamps a corner drag using the node's computeSize, including a
  // generic widget-width allowance. Our responsive DOM owns the width floor.
  const computeSize = node.computeSize;
  node.computeSize = function (...args) {
    const size = computeSize.apply(this, args);
    size[0] = MIN_WIDTH;
    return size;
  };
  node.setSize([INITIAL_WIDTH, Math.max(node.size[1], node.computeSize()[1])]);
  const accent = () => state.accent || app.ui.settings.getSettingValue(ACCENT) || BRAND;
  function commit() {
    backing.value = JSON.stringify(state);
    backing.callback?.(backing.value);
    render();
    node.graph?.change?.();
    node.setDirtyCanvas?.(true, true);
  }
  // Cosmetic edits are workflow state. Only the active target affects execution caching.
  backing.serializeValue = () => {
    const group = activeGroup(state);
    const { mp, ratio, exact, width, height } = effectiveRow(group.rows[group.selected], state);
    const row = exact ? { exact, width, height } : { mp, ratio };
    return JSON.stringify({ rows: [row], orientation: state.orientation, snap: state.snap, batch: state.batch });
  };
  function settings() {
    panel?.close();
    panel = openSettings(state, commit, accent, value => app.ui.settings.setSettingValueAsync(ACCENT, value));
  }
  function flip() {
    state.orientation = state.orientation === "portrait" ? "landscape" : "portrait";
    commit();
  }
  function fold() { state.collapsed = !state.collapsed; commit(); }
  function mpPicker(row, mp, label) {
    const picker = element("select");
    picker.setAttribute("aria-label", label + " target MP");
    const values = MP_OPTIONS.includes(mp) ? MP_OPTIONS : [...MP_OPTIONS, mp].sort((a, b) => a - b);
    for (const value of values) picker.add(new Option(value + "MP", value));
    picker.add(new Option("Custom…", "custom"));
    picker.value = String(mp);
    picker.onchange = () => {
      if (picker.value !== "custom") {
        setRatioMP(row, state, Number(picker.value));
        commit();
        return;
      }
      const input = element("input");
      input.type = "number";
      input.step = "any";
      input.value = mp;
      input.setAttribute("aria-label", label + " custom megapixels");
      picker.replaceWith(input);
      input.focus();
      input.select();
      input.onblur = () => {
        if (validMP(input.value)) setRatioMP(row, state, Number(input.value));
        commit();
      };
      input.onkeydown = e => {
        if (e.key === "Escape") input.value = mp;
        if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); input.blur(); }
      };
    };
    return picker;
  }
  function render() {
    const scrollTop = root.querySelector(".wx-sizes-list")?.scrollTop || 0;
    root.replaceChildren();
    root.style.setProperty("--wx-sizes-accent", accent());
    const toolbar = element("div");
    toolbar.className = "wx-sizes-toolbar";
    toolbar.append(button(state.collapsed ? "▸" : "▾", state.collapsed ? "Expand sizes" : "Collapse sizes", fold));
    for (const orientation of ["Portrait", "Landscape"]) {
      const choice = button(orientation, orientation, () => {
        state.orientation = orientation.toLowerCase();
        commit();
      });
      choice.setAttribute("aria-pressed", String(state.orientation === orientation.toLowerCase()));
      choice.replaceChildren(element("span", orientation), element("abbr", orientation[0]));
      toolbar.append(choice);
    }
    toolbar.append(button("⚙", "Sizes X settings", settings));
    const list = element("div");
    list.className = "wx-sizes-list";
    const group = activeGroup(state);
    group.rows.forEach((row, index) => {
      if (state.collapsed && index !== group.selected) return;
      const target = effectiveRow(row, state);
      const ratioMode = state.mode === "ratios";
      const label = ratioMode ? orientedRatio(row, state) : rowLabel(row, state);
      const pixels = dimensions(target, state).join(" × ");
      const choice = button(label, pixels, () => { group.selected = index; commit(); });
      choice.setAttribute("aria-label", label + ", " + pixels);
      choice.setAttribute("aria-pressed", String(index === group.selected));
      if (row.star) choice.append(element("span", "★"));
      if (ratioMode) {
        const line = element("div");
        line.className = "wx-ratio-row";
        line.append(mpPicker(row, target.mp, label), choice);
        list.append(line);
      } else list.append(choice);
    });
    const batch = element("label");
    batch.append(element("span", "Latent batch"), element("abbr", "Batch"));
    const count = element("input");
    count.type = "number";
    count.setAttribute("aria-label", "Latent batch");
    count.min = 1;
    count.max = 64;
    count.value = state.batch;
    count.onchange = () => {
      state.batch = Math.min(64, Math.max(1, Math.trunc(Number(count.value)) || 1));
      commit();
    };
    batch.append(count);
    root.append(toolbar, list, batch);
    list.scrollTop = scrollTop;
  }
  for (const name of ["pointerdown", "mousedown", "click", "keydown"]) {
    root.addEventListener(name, e => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); });
  }
  node.wxSizes = { settings, flip, fold, restore() { state = readState(backing.value); render(); } };
  const removed = node.onRemoved;
  node.onRemoved = function (...args) { panel?.close(); return removed?.apply(this, args); };
  queueMicrotask(() => node.wxSizes.restore());
}

app.registerExtension({
  name: "WorkflowX.SizesX",
  settings: [{ id: ACCENT, name: "Sizes X default accent", type: "text", defaultValue: BRAND }],
  nodeCreated(node) { if (node.comfyClass === CLASS) attach(node); },
  loadedGraphNode(node) { if (node.comfyClass === CLASS) node.wxSizes?.restore(); },
  getNodeMenuItems(node) {
    if (!node.wxSizes) return [];
    return [
      { content: "Sizes X settings", callback: node.wxSizes.settings },
      { content: "Flip orientation", callback: node.wxSizes.flip },
      { content: "Expand / collapse sizes", callback: node.wxSizes.fold },
    ];
  },
});
