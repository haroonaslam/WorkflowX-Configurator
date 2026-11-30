import { graphGroups, graphNodes } from "./key_config_graph.mjs";

export const NAVIGATOR = "NavigatorX";
export const NAVIGATOR_SETTINGS = "workflowx_navigator";
export const NAVIGATOR_WIDTH = 148;
export const NAVIGATOR_HEIGHT = 28;
export const DEFAULT_MARGIN = 24;
const POINTS = "workflowx_navigator_points";

export function navigatorArrangement(buttons, layout, grid) {
  let columns = layout === "horizontal" ? buttons.length : 1;
  if (layout === "grid") {
    if (!Number.isSafeInteger(grid?.rows) || !Number.isSafeInteger(grid?.columns) ||
        grid.rows < 1 || grid.columns < 1 || grid.rows * grid.columns < buttons.length) return [];
    columns = grid.columns;
  }
  const left = Math.min(...buttons.map((button) => button.pos[0]));
  const top = Math.min(...buttons.map((button) => button.pos[1]));
  const axis = layout === "horizontal" ? 0 : 1;
  const ordered = [...buttons].sort((a, b) => a.pos[axis] - b.pos[axis] || a.pos[1 - axis] - b.pos[1 - axis]);
  return ordered.map((button, index) => ({
    button,
    position: [
      left + (index % columns) * (NAVIGATOR_WIDTH + 1),
      top + Math.floor(index / columns) * (NAVIGATOR_HEIGHT + 1),
    ],
  }));
}

export function navigatorSettings(node) {
  return node.properties?.[NAVIGATOR_SETTINGS] ?? {};
}

export function targetRef(target, group = false) {
  return group ? { groupId: String(target.id) } : { id: String(target.id), type: target.type };
}

export function navigatorTargetKey(ref) {
  if (!ref) return "";
  if (ref.pointId !== undefined) return `point:${ref.pointId}`;
  return ref.groupId !== undefined ? `group:${ref.groupId}` : ref.id;
}

export function navigatorTargetKind(ref) {
  if (ref.pointId !== undefined) return "point";
  return ref.groupId !== undefined ? "group" : "node";
}

export function navigatorPoints(graph) {
  const points = graph?.extra?.[POINTS];
  return Array.isArray(points) ? points.filter((point) => point && typeof point.id === "string" &&
    typeof point.name === "string" && Number.isFinite(point.x) && Number.isFinite(point.y)) : [];
}

export function saveNavigatorPoint(graph, point) {
  const points = navigatorPoints(graph);
  const index = points.findIndex((existing) => existing.id === point.id);
  if (index === -1) points.push(point);
  else points[index] = point;
  graph.extra = { ...graph.extra, [POINTS]: points };
}

export function removeNavigatorPoint(graph, id) {
  const points = navigatorPoints(graph);
  const remaining = points.filter((point) => point.id !== id);
  if (remaining.length !== points.length) graph.extra = { ...graph.extra, [POINTS]: remaining };
}

export function navigatorTargets(graph) {
  return [
    ...graphNodes(graph).filter((node) => node.type !== NAVIGATOR)
      .map((target) => ({ target, ref: targetRef(target) })),
    ...graphGroups(graph).map((target) => ({ target, ref: targetRef(target, true) })),
    ...navigatorPoints(graph).map((target) => ({ target, ref: { pointId: target.id } })),
  ];
}

export function resolveNavigatorTarget(graph, ref) {
  if (!graph || !ref) return null;
  if (ref.pointId !== undefined) {
    return navigatorPoints(graph).find((point) => point.id === ref.pointId) ?? null;
  }
  if (ref.groupId !== undefined) {
    return graphGroups(graph).find((group) => String(group.id) === ref.groupId) ?? null;
  }
  const node = graph.getNodeById?.(ref.id)
    ?? graphNodes(graph).find((candidate) => String(candidate.id) === ref.id);
  return node && node.type !== NAVIGATOR && node.type === ref.type ? node : null;
}

export function targetName(target) {
  return String(target.getTitle?.() || target.title || target.type || target.name || "Group");
}

export function navigatorTargetBounds(target, ref) {
  return ref.pointId !== undefined ? [target.x, target.y, 0, 0] : target.getBounding();
}

export function navigatorGroups(graph) {
  const groups = new Map();
  if (!graph) return groups;
  for (const node of graphNodes(graph)) {
    if (node.type !== NAVIGATOR) continue;
    const settings = navigatorSettings(node);
    const target = resolveNavigatorTarget(graph, settings.target);
    if (!target) continue;
    const key = navigatorTargetKey(settings.target);
    if (!groups.has(key)) groups.set(key, { target, ref: settings.target, buttons: [] });
    groups.get(key).buttons.push(node);
  }
  for (const group of groups.values()) {
    group.buttons.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
    group.view = group.buttons.find((node) => navigatorSettings(node).primary) ?? group.buttons[0];
    group.shortcut = navigatorSettings(group.view).shortcut ?? "";
  }
  return groups;
}

export function unavailableNavigatorShortcuts(groups, targetGroup, button) {
  return new Set([...groups.values()]
    .filter((group) => group !== targetGroup && group.shortcut && group.buttons.some((node) => node !== button))
    .map((group) => group.shortcut));
}

export function saveNavigatorSettings(graph, button, next) {
  const groups = navigatorGroups(graph);
  const target = resolveNavigatorTarget(graph, next.target);
  const group = target && groups.get(navigatorTargetKey(next.target));
  const shortcut = /^[0-9]$/.test(next.shortcut) ? next.shortcut : "";
  if (unavailableNavigatorShortcuts(groups, group, button).has(shortcut)) {
    return `Shortcut ${shortcut} is already assigned to another target.`;
  }

  const peers = group?.buttons.filter((node) => node !== button) ?? [];
  const existingDefault = peers.includes(group?.view) ? group.view : peers[0];
  const view = next.primary || !existingDefault ? button : existingDefault;
  button.properties[NAVIGATOR_SETTINGS] = { ...next, shortcut, primary: view === button };
  for (const peer of peers) {
    peer.properties[NAVIGATOR_SETTINGS] = { ...navigatorSettings(peer), shortcut, primary: peer === view };
  }
  return "";
}

export function syncNavigatorView(graph, source, { left, top, zoom }, { includeSingle = false } = {}) {
  const key = navigatorTargetKey(navigatorSettings(source).target);
  const group = navigatorGroups(graph).get(key);
  if (!group?.buttons.includes(source) || (!includeSingle && group.buttons.length < 2)) return 0;
  for (const button of group.buttons) {
    button.properties[NAVIGATOR_SETTINGS] = { ...navigatorSettings(button), left, top, zoom };
  }
  return group.buttons.length - 1;
}

export function captureNavigatorView(bounds, canvas, origin = [0, 0]) {
  const { scale, offset } = canvas;
  return {
    left: Number(((bounds[0] + offset[0]) * scale - origin[0]).toFixed(2)),
    top: Number(((bounds[1] + offset[1]) * scale - origin[1]).toFixed(2)),
    zoom: Number((scale * 100).toFixed(4)),
  };
}

export function navigatorViewport(bounds, view, canvas, origin = [0, 0]) {
  const scale = Math.min(canvas.max_scale ?? Infinity,
    Math.max(canvas.min_scale ?? 0, view.zoom ? view.zoom / 100 : canvas.scale));
  return {
    scale,
    offset: [
      (origin[0] + (view.left ?? DEFAULT_MARGIN)) / scale - bounds[0],
      (origin[1] + (view.top ?? DEFAULT_MARGIN)) / scale - bounds[1],
    ],
  };
}
