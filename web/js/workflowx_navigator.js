import { app } from "../../scripts/app.js";
import { graphGroups, graphNodes } from "./key_config_graph.mjs";
import { installQuickGroupMenu } from "./workflowx_quick_group_menu.mjs?workflowx=4";
import {
  DEFAULT_MARGIN, NAVIGATOR, NAVIGATOR_HEIGHT as HEIGHT, NAVIGATOR_SETTINGS, NAVIGATOR_WIDTH as WIDTH,
  captureNavigatorView, navigatorArrangement, navigatorGroups, navigatorPoints, navigatorSettings,
  navigatorTargetBounds, navigatorTargetKey, navigatorTargetKind, navigatorTargets, navigatorViewport,
  removeNavigatorPoint, resolveNavigatorTarget, saveNavigatorPoint, saveNavigatorSettings, targetName, targetRef,
  syncNavigatorView, unavailableNavigatorShortcuts,
} from "./workflowx_navigator_state.mjs";

let popup;
let popupGraph;
let highlight;
let highlightFrame;

function button(text, label, callback) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  if (label) {
    element.title = label;
    element.setAttribute("aria-label", label);
  }
  if (callback) element.addEventListener("click", callback);
  return element;
}

function changeGraph(graph, operation) {
  graph.beforeChange?.();
  app.canvas.emitBeforeChange?.();
  try {
    return operation();
  } finally {
    graph.afterChange?.();
    app.canvas.emitAfterChange?.();
    app.canvas.setDirty?.(true, true);
  }
}

function placeButton(graph, node, x, y) {
  const buttons = graphNodes(graph).filter((item) => item.type === NAVIGATOR);
  while (buttons.some((item) => x < item.pos[0] + WIDTH && x + WIDTH > item.pos[0] &&
    y < item.pos[1] + HEIGHT && y + HEIGHT > item.pos[1])) y += HEIGHT + 8;
  node.pos = [x, y];
}

function addButton(graph, node, x, y) {
  placeButton(graph, node, x, y);
  changeGraph(graph, () => graph.add(node));
  refreshCanvas();
}

function createForTarget(target, group = false) {
  const graph = target.graph;
  if (!graph || graph !== app.canvas.graph) return;
  const node = globalThis.LiteGraph.createNode(NAVIGATOR);
  if (!node) return;
  const [x, y] = target.getBounding();
  const ref = targetRef(target, group);
  const shortcut = navigatorGroups(graph).get(navigatorTargetKey(ref))?.shortcut ?? "";
  node.properties[NAVIGATOR_SETTINGS] = { target: ref, shortcut };
  addButton(graph, node, x, y - HEIGHT - 8);
}

export function navigatorNodeMenuItems(target) {
  if (target.type === NAVIGATOR || !target.graph) return [];
  return [{
    content: "WorkflowX: Create NavigatorX for this node",
    callback: () => createForTarget(target),
  }];
}

function groupMenuItems(group, x, y) {
  const canvas = app.canvas;
  if (canvas?.graph !== group.graph || !graphGroups(group.graph).includes(group)) return [];
  const inTitlebar = group.isPointInTitlebar?.(x, y)
    ?? (y >= group.pos[1] && y < group.pos[1] + (group.titleHeight ?? group.font_size * 1.4));
  if (!inTitlebar) return pointMenuItems(canvas, x, y);
  return [{
    content: "WorkflowX: Create NavigatorX for this group",
    callback: () => createForTarget(group, true),
  }];
}

function duplicateButton(node) {
  const graph = node.graph;
  if (!graph || graph !== app.canvas.graph) return;
  const copy = node.clone();
  if (copy) addButton(graph, copy, node.pos[0], node.pos[1] + HEIGHT + 8);
}

function selectedNavigatorButtons(canvas) {
  return [...(canvas.selectedItems ?? [])].filter((item) => item.type === NAVIGATOR && item.graph === canvas.graph);
}

function arrangeMenuItems(canvas) {
  const graph = canvas?.graph;
  if (!graph) return [];
  const buttons = selectedNavigatorButtons(canvas);
  if (buttons.length < 2) return [];
  const currentSelection = () => canvas.graph === graph
    ? buttons.filter((button) => button.graph === graph && canvas.selectedItems.has(button))
    : [];
  return [{
    content: "WorkflowX: Arrange NavigatorX buttons",
    has_submenu: true,
    submenu: {
      options: ["Vertical", "Horizontal", "Grid"].map((content) => ({
        content,
        callback: (_value, _options, event) => {
          const selected = currentSelection();
          if (selected.length < 2) return;
          if (content === "Grid") openGridSettings(graph, currentSelection, event);
          else applyArrangement(graph, navigatorArrangement(selected, content.toLowerCase()));
        },
      })),
    },
  }];
}

function applyArrangement(graph, placements) {
  changeGraph(graph, () => {
    for (const { button, position } of placements) button.pos = position;
  });
}

function flashTarget(canvas, target) {
  highlight?.remove();
  cancelAnimationFrame(highlightFrame);
  const clip = document.createElement("div");
  const ring = document.createElement("div");
  clip.className = "workflowx-navigator-highlight";
  clip.append(ring);
  document.body.append(clip);
  highlight = clip;
  const start = performance.now();
  function paint(now) {
    if (now - start >= 700 || canvas.graph !== target.graph) {
      clip.remove();
      return;
    }
    const viewport = canvas.canvas.getBoundingClientRect();
    const bounds = target.getBounding();
    const [x, y] = canvas.ds.convertOffsetToCanvas(bounds);
    const scale = canvas.ds.scale;
    Object.assign(clip.style, {
      left: `${viewport.left}px`, top: `${viewport.top}px`,
      width: `${viewport.width}px`, height: `${viewport.height}px`,
    });
    Object.assign(ring.style, {
      left: `${x}px`, top: `${y}px`, width: `${bounds[2] * scale}px`,
      height: `${bounds[3] * scale}px`, opacity: String(1 - (now - start) / 700),
    });
    highlightFrame = requestAnimationFrame(paint);
  }
  paint(start);
}

function visibleCanvasOrigin(canvas) {
  const rect = canvas.canvas.getBoundingClientRect();
  const sidebar = document.querySelector('[data-testid="side-toolbar"]')?.getBoundingClientRect();
  const toolbar = document.querySelector('[data-testid="action-bar-card"]')?.getBoundingClientRect();
  const left = sidebar?.width && sidebar.left < rect.left + rect.width / 2 ? sidebar.right : rect.left;
  const top = toolbar?.height && toolbar.top < rect.top + rect.height / 2 ? toolbar.bottom : rect.top;
  return [Math.max(0, left - rect.left), Math.max(0, top - rect.top)];
}

function jump(node) {
  const canvas = app.canvas;
  const settings = navigatorSettings(node);
  if (canvas?.graph !== node.graph) return;
  const target = resolveNavigatorTarget(node.graph, settings.target);
  if (!target) return;
  const bounds = navigatorTargetBounds(target, settings.target);
  const view = navigatorViewport(bounds, settings, canvas.ds, visibleCanvasOrigin(canvas));
  canvas.ds.scale = view.scale;
  canvas.ds.offset = view.offset;
  canvas.setDirty(true, true);
  if (settings.target.pointId === undefined) flashTarget(canvas, target);
}

function openPopup(anchor, graph, content, position) {
  popup?.hidePopover();
  content.setAttribute("popover", "auto");
  content.classList.add("workflowx-navigator-popup");
  document.body.append(content);
  popup = content;
  popupGraph = graph;
  content.addEventListener("toggle", (event) => {
    if (event.newState !== "closed") return;
    content.remove();
    if (popup === content) {
      popup = null;
      popupGraph = null;
    }
  });
  content.showPopover(anchor ? { source: anchor } : undefined);
  const rect = position ?? anchor.getBoundingClientRect();
  const padding = 8;
  const above = rect.bottom + content.offsetHeight + padding > window.innerHeight;
  content.style.left = `${Math.max(padding, Math.min(rect.left, window.innerWidth - content.offsetWidth - padding))}px`;
  content.style.top = `${Math.max(padding, above ? rect.top - content.offsetHeight - 4 : rect.bottom + 4)}px`;
}

function field(form, title, input) {
  const label = document.createElement("label");
  label.textContent = title;
  label.append(input);
  form.append(label);
  return input;
}

function input(type, value = "") {
  const element = document.createElement("input");
  element.type = type;
  element.value = value;
  return element;
}

function numberField(form, title, value, minimum) {
  const element = field(form, title, input("number", value));
  if (minimum !== undefined) element.min = minimum;
  element.step = "1";
  return element;
}

function openGridSettings(graph, currentSelection, event) {
  const selected = currentSelection();
  const form = document.createElement("form");
  form.setAttribute("aria-label", "Arrange NavigatorX grid");
  const defaultColumns = Math.ceil(Math.sqrt(selected.length));
  const dimensions = document.createElement("div");
  dimensions.className = "workflowx-navigator-grid-dimensions";
  form.append(dimensions);
  const rows = numberField(dimensions, "Rows", Math.ceil(selected.length / defaultColumns), 1);
  const columns = numberField(dimensions, "Columns", defaultColumns, 1);
  rows.required = columns.required = true;
  rows.autofocus = true;
  const status = document.createElement("div");
  status.setAttribute("role", "alert");
  const count = document.createElement("div");
  count.textContent = `${selected.length} buttons selected`;
  const footer = document.createElement("div");
  footer.className = "workflowx-navigator-footer";
  const apply = button("Arrange");
  apply.type = "submit";
  footer.append(button("Cancel", null, () => form.hidePopover()), apply);
  form.append(count, status, footer);
  form.addEventListener("input", () => { status.textContent = ""; });
  form.addEventListener("submit", (submitEvent) => {
    submitEvent.preventDefault();
    const buttons = currentSelection();
    if (buttons.length < 2) {
      status.textContent = "Select at least two NavigatorX buttons.";
      return;
    }
    const placements = navigatorArrangement(buttons, "grid", {
      rows: rows.valueAsNumber, columns: columns.valueAsNumber,
    });
    if (!placements.length) {
      status.textContent = `The grid needs at least ${buttons.length} slots.`;
      return;
    }
    applyArrangement(graph, placements);
    form.hidePopover();
  });
  const anchor = selected[0].widgets?.[0]?.element ?? app.canvas.canvas;
  const position = event?.clientX || event?.clientY
    ? { left: event.clientX, top: event.clientY, bottom: event.clientY } : undefined;
  openPopup(anchor, graph, form, position);
}

function openPointForm(graph, x, y, position) {
  const form = document.createElement("form");
  form.setAttribute("aria-label", "Add NavigatorX canvas point");
  const name = field(form, "Point name", input("text"));
  name.required = true;
  name.autofocus = true;
  const footer = document.createElement("div");
  footer.className = "workflowx-navigator-footer";
  const save = button("Save point");
  save.type = "submit";
  footer.append(button("Cancel", null, () => form.hidePopover()), save);
  form.append(footer);
  name.addEventListener("input", () => name.setCustomValidity(""));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) {
      name.setCustomValidity("Enter a name for this point.");
      name.reportValidity();
      return;
    }
    if (app.canvas.graph !== graph) return;
    const node = globalThis.LiteGraph.createNode(NAVIGATOR);
    if (!node) return;
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-");
    node.properties[NAVIGATOR_SETTINGS] = { target: { pointId: id }, primary: true };
    placeButton(graph, node, x, y + 8);
    changeGraph(graph, () => {
      graph.add(node);
      saveNavigatorPoint(graph, { id, x, y, name: title });
    });
    refreshCanvas();
    form.hidePopover();
  });
  openPopup(null, graph, form, position);
}

function pointMenuItems(canvas, x, y) {
  const graph = canvas.graph;
  if (!graph || !Number.isFinite(x) || !Number.isFinite(y) || graph.getNodeOnPos?.(x, y) ||
      graph.getRerouteOnPos?.(x, y, canvas._visibleReroutes)) return [];
  const [offsetX, offsetY] = canvas.ds.convertOffsetToCanvas([x, y]);
  const rect = canvas.canvas.getBoundingClientRect();
  const position = { left: rect.left + offsetX, top: rect.top + offsetY, bottom: rect.top + offsetY };
  return [{
    content: "WorkflowX: Add NavigatorX canvas point",
    callback: () => {
      if (canvas.graph === graph) openPointForm(graph, x, y, position);
    },
  }];
}

function canvasPointMenuItems(canvas) {
  if (!canvas.graph_mouse) return [];
  const [x, y] = canvas.graph_mouse;
  // The group menu supplies its own action based on whether the title bar was clicked.
  if (canvas.graph?.getGroupOnPos?.(x, y)) return [];
  const actions = pointMenuItems(canvas, x, y);
  return actions.length ? [...actions, ...arrangeMenuItems(canvas)] : actions;
}

function targetSuffix(ref) {
  const kind = navigatorTargetKind(ref);
  return kind === "node" ? "" : ` (${kind})`;
}

function openSettings(node, anchor) {
  if (popup?.navigator === node) {
    popup.hidePopover();
    return;
  }
  const graph = node.graph;
  const settings = navigatorSettings(node);
  const form = document.createElement("form");
  form.navigator = node;
  form.setAttribute("aria-label", "NavigatorX settings");
  const label = field(form, "Button label", input("text", settings.label));
  label.placeholder = "Use target name";
  const search = field(form, "Find a target", input("search"));
  const target = field(form, "Target", document.createElement("select"));
  target.required = true;
  const pointName = field(form, "Point name", input("text"));
  let targetId = resolveNavigatorTarget(graph, settings.target) ? navigatorTargetKey(settings.target) : "";
  const shortcut = field(form, "Shortcut number", document.createElement("select"));
  shortcut.append(new Option("None", ""), ...Array.from({ length: 10 }, (_, i) => new Option(String(i), String(i))));
  const dimensions = document.createElement("div");
  dimensions.className = "workflowx-navigator-dimensions";
  form.append(dimensions);
  const left = numberField(dimensions, "Left (px)", settings.left ?? DEFAULT_MARGIN);
  const top = numberField(dimensions, "Top (px)", settings.top ?? DEFAULT_MARGIN);
  const zoom = numberField(dimensions, "Zoom (%)", settings.zoom ?? "", 1);
  for (const control of [left, top, zoom]) control.step = "any";
  zoom.placeholder = "Current";
  const useCurrent = button("Set to current zoom", null, () => {
    zoom.value = String(Math.round(app.canvas.ds.scale * 100));
  });
  form.append(useCurrent);
  const primary = input("checkbox");
  const primaryLabel = field(form, "Use for shortcut and toolbar", primary).parentElement;
  primaryLabel.className = "workflowx-navigator-primary";
  const status = document.createElement("div");
  status.setAttribute("role", "alert");
  const syncStatus = document.createElement("div");
  syncStatus.setAttribute("role", "status");
  const footer = document.createElement("div");
  footer.className = "workflowx-navigator-footer";
  const save = button("Save");
  save.type = "submit";
  const duplicate = button("Duplicate", "Duplicate this button with its saved settings", () => {
    form.hidePopover();
    duplicateButton(node);
  });
  const sync = button("Sync", "Sync padding and zoom to buttons that share this target", () => {
    if (node.graph !== graph || app.canvas.graph !== graph || targetId !== navigatorTargetKey(navigatorSettings(node).target)) return;
    if (![left, top, zoom].every((control) => control.reportValidity())) return;
    const count = changeGraph(graph, () => syncNavigatorView(graph, node, readView()));
    if (!count) return;
    syncStatus.textContent = count === 1
      ? "Synced padding and zoom to 1 other button."
      : `Synced padding and zoom to ${count} other buttons.`;
  });
  const actions = document.createElement("div");
  actions.className = "workflowx-navigator-view-actions";
  actions.append(duplicate, sync);
  footer.append(actions, button("Cancel", null, () => form.hidePopover()), save);
  form.append(status, syncStatus, footer);

  function readView() {
    return {
      left: left.value === "" ? DEFAULT_MARGIN : left.valueAsNumber,
      top: top.value === "" ? DEFAULT_MARGIN : top.valueAsNumber,
      zoom: zoom.value === "" ? null : zoom.valueAsNumber,
    };
  }

  function refreshChoices() {
    const query = search.value.trim().toLowerCase();
    const targets = navigatorTargets(graph);
    const titles = new Map();
    for (const { target: item } of targets) titles.set(targetName(item), (titles.get(targetName(item)) ?? 0) + 1);
    const choices = targets.filter(({ target: item, ref }) => navigatorTargetKey(ref) === targetId
      || `${targetName(item)} ${item.type || navigatorTargetKind(ref)} ${item.id}`.toLowerCase().includes(query));
    target.replaceChildren(new Option(settings.target && !resolveNavigatorTarget(graph, settings.target)
      ? "Target missing. Choose a target…" : "Choose a target…", ""), ...choices.map(({ target: item, ref }) => {
      const name = targetName(item);
      const identifier = titles.get(name) > 1 ? ` #${item.id}` : "";
      return new Option(`${name}${targetSuffix(ref)}${identifier}`, navigatorTargetKey(ref));
    }));
    target.value = targetId;
  }

  function choice() {
    return navigatorTargets(graph).find(({ ref }) => navigatorTargetKey(ref) === targetId);
  }

  function refreshShared() {
    const selected = choice();
    const isPoint = selected?.ref.pointId !== undefined;
    pointName.parentElement.hidden = !isPoint;
    pointName.required = isPoint;
    pointName.value = isPoint ? selected.target.name : "";
    const groups = navigatorGroups(graph);
    const group = groups.get(targetId);
    const unavailable = unavailableNavigatorShortcuts(groups, group, node);
    for (const option of shortcut.options) {
      if (!option.value) continue;
      option.disabled = unavailable.has(option.value);
      option.textContent = option.disabled ? `${option.value} (unavailable)` : option.value;
    }
    shortcut.value = group?.shortcut ?? "";
    const peers = group?.buttons.some((item) => item !== node) ?? false;
    sync.disabled = !peers || !group.buttons.includes(node);
    primary.checked = !peers || group.view === node;
    primary.disabled = !peers;
  }

  search.addEventListener("input", refreshChoices);
  target.addEventListener("change", () => {
    targetId = target.value;
    status.textContent = "";
    refreshShared();
  });
  shortcut.addEventListener("change", () => { status.textContent = ""; });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const selected = choice();
    if (!selected || node.graph !== graph || app.canvas.graph !== graph) {
      status.textContent = "Choose a target on the current canvas.";
      return;
    }
    const name = pointName.value.trim();
    if (selected.ref.pointId !== undefined && !name) {
      status.textContent = "Enter a name for this point.";
      return;
    }
    const next = {
      target: selected.ref, label: label.value.trim(), shortcut: shortcut.value,
      ...readView(), primary: primary.checked,
    };
    const error = changeGraph(graph, () => {
      const result = saveNavigatorSettings(graph, node, next);
      if (!result && selected.ref.pointId !== undefined && name !== selected.target.name) {
        saveNavigatorPoint(graph, { ...selected.target, name });
      }
      return result;
    });
    if (error) {
      status.textContent = error;
      return;
    }
    refreshCanvas();
    form.hidePopover();
  });
  refreshChoices();
  refreshShared();
  openPopup(anchor, graph, form);
}

function extendsSelection(event) {
  return event.shiftKey || event.ctrlKey || event.metaKey;
}

function attachControls(node) {
  const row = document.createElement("div");
  row.className = "workflowx-navigator-row";
  const main = button("", null, (event) => {
    if (extendsSelection(event)) return;
    if (resolveNavigatorTarget(node.graph, navigatorSettings(node).target)) jump(node);
    else openSettings(node, gear);
  });
  main.className = "workflowx-navigator-main";
  const gear = button("⚙", "NavigatorX settings", () => openSettings(node, gear));
  gear.className = "workflowx-navigator-gear";
  row.append(main, gear);
  for (const event of ["pointerdown", "pointerup", "click", "dblclick"]) {
    row.addEventListener(event, (e) => e.stopPropagation());
  }
  row.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const canvas = app.canvas;
    canvas.canvas.focus({ preventScroll: true });
    if (!canvas.selectedItems?.has(node)) canvas.selectNode?.(node);
    canvas.adjustMouseEvent?.(event);
    canvas.processContextMenu?.(node, event);
  });
  let drag;
  main.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const canvas = app.canvas;
    // This DOM widget handles its own pointer events, so LiteGraph never selects it.
    event.preventDefault();
    canvas.canvas.focus({ preventScroll: true });
    if (!canvas.selectedItems.has(node)) canvas.selectNode(node, extendsSelection(event));
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      graph: canvas.graph,
      origins: selectedNavigatorButtons(canvas).map((button) => ({ button, pos: [...button.pos] })),
    };
    main.setPointerCapture(event.pointerId);
  });
  main.addEventListener("pointermove", (event) => {
    const canvas = app.canvas;
    if (event.pointerId !== drag?.id || canvas.graph !== drag.graph) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.graph.beforeChange?.();
      canvas.emitBeforeChange?.();
      drag.moved = true;
    }
    const scale = canvas.ds.scale;
    for (const { button, pos } of drag.origins) {
      if (button.graph === drag.graph) button.pos = [pos[0] + dx / scale, pos[1] + dy / scale];
    }
    canvas.setDirty?.(true, true);
  });
  function endDrag(event) {
    if (event.pointerId !== drag?.id) return;
    if (drag.moved) {
      drag.graph.afterChange?.();
      app.canvas.emitAfterChange?.();
      main.addEventListener("click", suppressDragClick, { capture: true, once: true });
      setTimeout(() => main.removeEventListener("click", suppressDragClick, true), 0);
    }
    drag = null;
  }
  function suppressDragClick(event) { event.stopImmediatePropagation(); }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) main.addEventListener(event, endDrag);
  node.addDOMWidget("navigatorx_button", "custom", row, {
    // NavigatorX selects on pointerdown. The classic renderer's click handler
    // would replace that selection with just this button.
    serialize: false, hideOnZoom: false, margin: 0, selectOn: [],
    getMinHeight: () => HEIGHT, getMaxHeight: () => HEIGHT,
  });
  return (groups) => {
    const settings = navigatorSettings(node);
    const target = resolveNavigatorTarget(node.graph, settings.target);
    const group = target && groups.get(navigatorTargetKey(settings.target));
    const label = settings.label || (target ? targetName(target) : settings.target ? "Target missing" : NAVIGATOR);
    const description = target
      ? `Go to ${targetName(target)}${settings.label ? ` · ${settings.label}` : ""}${group?.shortcut ? ` (shortcut ${group.shortcut})` : ""}`
      : settings.target ? "Target missing. Choose another node" : "Choose a NavigatorX target";
    if (main.textContent !== label) main.textContent = label;
    main.title = description;
    main.setAttribute("aria-label", description);
  };
}

function refreshCanvas() {
  const graph = app.canvas?.graph;
  if (popup && (popupGraph !== graph || (popup.navigator && popup.navigator.graph !== graph))) popup.hidePopover();
  const groups = navigatorGroups(graph);
  for (const node of graphNodes(graph)) if (node.type === NAVIGATOR) node.refreshNavigator(groups);
}

function manageCanvasPoints(anchor, graph) {
  const panel = document.createElement("div");
  panel.navigatorToolbar = true;
  panel.setAttribute("aria-label", "Manage NavigatorX canvas points");
  const back = button("Back to destinations", null, () => menuForToolbar(anchor, true));
  const list = document.createElement("div");
  function render() {
    list.replaceChildren();
    const points = navigatorPoints(graph).sort((a, b) => a.name.localeCompare(b.name));
    if (!points.length) list.textContent = "No canvas points on this canvas.";
    for (const { id, name } of points) {
      const row = document.createElement("div");
      row.className = "workflowx-navigator-point-row";
      const title = document.createElement("span");
      title.textContent = name;
      title.title = name;
      const remove = button("Delete", `Delete canvas point ${name}`, () => {
        if (app.canvas.graph !== graph) return;
        changeGraph(graph, () => removeNavigatorPoint(graph, id));
        refreshCanvas();
        render();
        (list.querySelector("button") ?? back).focus({ preventScroll: true });
      });
      row.append(title, remove);
      list.append(row);
    }
  }
  render();
  panel.append(list, back);
  openPopup(anchor, graph, panel);
  back.focus({ preventScroll: true });
}

function menuForToolbar(anchor, fromManager = false) {
  if (popup?.navigatorToolbar && !fromManager) {
    popup.hidePopover();
    return;
  }
  const graph = app.canvas.graph;
  const menu = document.createElement("div");
  menu.navigatorToolbar = true;
  menu.setAttribute("aria-label", "NavigatorX destinations");
  const status = document.createElement("div");
  status.setAttribute("role", "status");
  const groups = [...navigatorGroups(graph).values()].sort((a, b) => targetName(a.target).localeCompare(targetName(b.target)));
  if (!groups.length) menu.textContent = "No NavigatorX targets on this canvas.";
  for (const { target, ref, view, shortcut } of groups) {
    const row = document.createElement("div");
    row.className = "workflowx-navigator-destination";
    const entry = button("", null, () => {
      menu.hidePopover();
      jump(view);
    });
    entry.className = "workflowx-navigator-entry";
    const title = document.createElement("span");
    title.textContent = navigatorSettings(view).label || targetName(target);
    entry.append(title);
    if (shortcut) {
      const key = document.createElement("kbd");
      key.textContent = shortcut;
      entry.append(key);
    }
    const capture = button("⟳", `Sync current canvas view for ${title.textContent}`, () => {
      const canvas = app.canvas;
      if (canvas.graph !== graph) return;
      const current = navigatorGroups(graph).get(navigatorTargetKey(ref));
      if (!current) return;
      const bounds = navigatorTargetBounds(current.target, current.ref);
      const settings = captureNavigatorView(bounds, canvas.ds, visibleCanvasOrigin(canvas));
      changeGraph(graph, () => syncNavigatorView(graph, current.view, settings, { includeSingle: true }));
      status.textContent = `Saved current view for ${title.textContent}.`;
    });
    capture.className = "workflowx-navigator-capture";
    row.append(entry, capture);
    menu.append(row);
  }
  if (navigatorPoints(graph).length) {
    const manage = button("Manage canvas points…", null, () => manageCanvasPoints(anchor, graph));
    manage.className = "workflowx-navigator-manage";
    menu.append(manage);
  }
  if (groups.length) menu.append(status);
  openPopup(anchor, graph, menu);
  menu.querySelector("button")?.focus({ preventScroll: true });
}

function handleShortcut(event) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey ||
      event.ctrlKey || event.metaKey || !/^[0-9]$/.test(event.key) || popup?.matches(":popover-open")) return;
  if (event.composedPath().some((element) => element.matches?.("input,textarea,select,[contenteditable],[role=textbox]"))) return;
  const matches = [...navigatorGroups(app.canvas?.graph).values()].filter((group) => group.shortcut === event.key);
  if (matches.length !== 1) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  jump(matches[0].view);
}

function installToolbar() {
  const anchor = button("↗", "NavigatorX destinations", () => menuForToolbar(anchor));
  anchor.className = "workflowx-navigator-toolbar";
  anchor.setAttribute("aria-haspopup", "dialog");
  const settings = app.menu?.settingsGroup?.element;
  if (settings?.parentElement) settings.before(anchor);
  else {
    anchor.classList.add("workflowx-navigator-toolbar-fallback");
    app.canvas.canvas.parentElement.append(anchor);
  }
}

function styles() {
  const style = document.createElement("style");
  style.textContent = `
    .workflowx-navigator-row {
      display:flex; align-items:stretch; gap:2px; height:${HEIGHT}px;
      color:var(--input-text,#ddd); font:12px system-ui; user-select:none; touch-action:none;
    }
    /* The Vue renderer applies its standard title offset and widget grid to headerless nodes. */
    .lg-node:has(.workflowx-navigator-row) {
      --min-node-width:${WIDTH}px !important; min-height:${HEIGHT}px;
      margin-top:${globalThis.LiteGraph.NODE_TITLE_HEIGHT}px;
    }
    .lg-node:has(.workflowx-navigator-row) [data-testid^="node-body-"] {
      padding:0; background:none; row-gap:0 !important;
    }
    .lg-node:has(.workflowx-navigator-row) [data-testid^="node-body-"] > :not([data-testid="node-widgets"]) {
      display:none;
    }
    .lg-node:has(.workflowx-navigator-row) [data-testid="node-widgets"] {
      grid-template-columns:0 minmax(0,1fr) 0; padding:0;
    }
    .lg-node .workflowx-navigator-row { flex:none; width:${WIDTH}px; height:${HEIGHT}px; }
    .workflowx-navigator-row button, .workflowx-navigator-popup button, .workflowx-navigator-toolbar {
      background:var(--comfy-input-bg,#252525); color:inherit; border:1px solid var(--border-color,#555);
      border-radius:4px; cursor:pointer; font:inherit;
    }
    .workflowx-navigator-row button:hover, .workflowx-navigator-popup button:hover,
    .workflowx-navigator-toolbar:hover { background:var(--comfy-menu-bg,#363636); }
    .workflowx-navigator-main { flex:1; min-width:0; padding:0 5px; overflow:hidden; text-align:left; text-overflow:ellipsis; white-space:nowrap; }
    .workflowx-navigator-gear { flex:0 0 24px; padding:0; }
    .workflowx-navigator-toolbar { width:32px; height:30px; align-self:center; font:18px system-ui; }
    .workflowx-navigator-toolbar-fallback { position:absolute; right:12px; top:12px; z-index:10; }
    .workflowx-navigator-popup {
      position:fixed; inset:auto; margin:0; box-sizing:border-box; width:max-content; min-width:245px;
      max-width:calc(100vw - 16px); max-height:calc(100vh - 16px); padding:10px;
      overflow:auto; background:var(--comfy-menu-bg,#252525); color:var(--input-text,#ddd);
      border:1px solid var(--border-color,#555); border-radius:6px; box-shadow:0 4px 16px #0007;
      font:12px system-ui;
    }
    form.workflowx-navigator-popup { width:285px; }
    .workflowx-navigator-popup label { display:block; margin:0 0 6px; }
    .workflowx-navigator-popup label[hidden] { display:none; }
    .workflowx-navigator-popup input:not([type=checkbox]), .workflowx-navigator-popup select {
      display:block; box-sizing:border-box; width:100%; min-width:0; margin-top:2px; padding:4px;
      color:inherit; background:var(--comfy-input-bg,#252525); border:1px solid var(--border-color,#555); border-radius:4px;
    }
    .workflowx-navigator-dimensions { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
    .workflowx-navigator-grid-dimensions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
    .workflowx-navigator-popup .workflowx-navigator-primary { display:flex; align-items:center; gap:6px; margin-top:8px; }
    .workflowx-navigator-primary input { order:-1; }
    .workflowx-navigator-popup button { padding:4px 7px; }
    .workflowx-navigator-footer { display:flex; justify-content:flex-end; gap:6px; margin-top:8px; }
    .workflowx-navigator-footer > :first-child { margin-right:auto; }
    .workflowx-navigator-view-actions { display:flex; gap:6px; }
    .workflowx-navigator-popup button:disabled { opacity:.5; cursor:default; }
    .workflowx-navigator-popup [role=alert] { color:var(--error-text,#ff9999); }
    .workflowx-navigator-destination { display:flex; gap:4px; }
    .workflowx-navigator-destination + .workflowx-navigator-destination { margin-top:3px; }
    .workflowx-navigator-entry { display:flex; flex:1; gap:12px; min-width:0; justify-content:space-between; text-align:left; }
    .workflowx-navigator-entry span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .workflowx-navigator-popup .workflowx-navigator-capture { flex:0 0 28px; padding:0; font-size:15px; }
    .workflowx-navigator-manage { display:block; width:100%; margin-top:8px; }
    .workflowx-navigator-point-row { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; }
    .workflowx-navigator-point-row span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .workflowx-navigator-highlight { position:fixed; overflow:hidden; pointer-events:none; z-index:100; }
    .workflowx-navigator-highlight div {
      position:absolute; box-sizing:border-box; border:2px solid var(--p-primary-400,#69bcff); border-radius:5px;
    }
  `;
  document.head.append(style);
}

app.registerExtension({
  name: "WorkflowX.NavigatorX",
  registerCustomNodes() {
    const { LiteGraph, LGraphNode } = globalThis;
    class NavigatorX extends LGraphNode {
      static title = NAVIGATOR;
      static size = [WIDTH, HEIGHT];
      static title_mode = LiteGraph.NO_TITLE;
      static collapsable = false;
      isVirtualNode = true;

      constructor() {
        super(NAVIGATOR);
        this.resizable = false;
        this.widgets_start_y = 0;
        this.setSize();
        this.refreshNavigator = attachControls(this);
      }

      onConfigure() {
        this.flags.collapsed = false;
        this.setSize();
      }

      setSize() {
        // Workflow loading can expand ordinary nodes to fit their widgets or the grid.
        super.setSize([WIDTH, HEIGHT]);
      }

      clone() {
        const copy = super.clone();
        if (copy) copy.properties[NAVIGATOR_SETTINGS] = { ...navigatorSettings(copy), primary: false };
        return copy;
      }

      drawBadges() {}
    }
    LiteGraph.registerNodeType(NAVIGATOR, NavigatorX);
    NavigatorX.category = "WorkflowX";
  },

  setup() {
    styles();
    installToolbar();
    installQuickGroupMenu(groupMenuItems);
    window.addEventListener("keydown", handleShortcut, true);
    setInterval(refreshCanvas, 250);
  },

  getNodeMenuItems(target) {
    if (target.type === NAVIGATOR) {
      const canvas = app.canvas;
      return canvas?.selectedItems?.has(target) ? arrangeMenuItems(canvas) : [];
    }
    return target.__workflowXNodeReplacerMenu ? [] : navigatorNodeMenuItems(target);
  },

  getCanvasMenuItems: canvasPointMenuItems,
});
