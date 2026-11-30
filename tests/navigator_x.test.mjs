import assert from "node:assert/strict";
import test from "node:test";
import {
  NAVIGATOR, NAVIGATOR_SETTINGS, captureNavigatorView, navigatorArrangement, navigatorGroups, navigatorSettings,
  navigatorTargetBounds, navigatorTargetKey, navigatorTargets, navigatorViewport,
  removeNavigatorPoint, resolveNavigatorTarget, saveNavigatorPoint, saveNavigatorSettings, targetName, targetRef,
  syncNavigatorView, unavailableNavigatorShortcuts,
} from "../web/js/workflowx_navigator_state.mjs";

test("NavigatorX arranges the given buttons with one canvas pixel between them", () => {
  const buttons = [
    { id: 1, pos: [300, 250] },
    { id: 2, pos: [70, 100] },
    { id: 3, pos: [20, 450] },
  ];
  const layout = (direction, grid) => navigatorArrangement(buttons, direction, grid)
    .map(({ button, position }) => [button.id, ...position]);
  assert.deepEqual(layout("vertical"), [[2, 20, 100], [1, 20, 129], [3, 20, 158]]);
  assert.deepEqual(layout("horizontal"), [[3, 20, 100], [2, 169, 100], [1, 318, 100]]);
  assert.deepEqual(layout("grid", { rows: 2, columns: 2 }), [[2, 20, 100], [1, 169, 100], [3, 20, 129]]);
  assert.deepEqual(layout("grid", { rows: 1, columns: 3 }), [[2, 20, 100], [1, 169, 100], [3, 318, 100]]);
  assert.deepEqual(layout("grid", { rows: 1, columns: 2 }), []);
});

test("NavigatorX syncs view settings only amongst buttons sharing the saved target", () => {
  const original = [
    { target: { id: "1", type: "EmptyImage" }, label: "Preview", shortcut: "1", primary: true },
    { target: { id: "1", type: "EmptyImage" }, label: "Close-up", shortcut: "1", primary: false },
    { target: { pointId: "overview" }, label: "Overview", shortcut: "2", primary: false },
  ];
  const initialView = { left: 10, top: 15, zoom: 90 };
  const buttons = original.map((settings, index) => ({
    id: index + 2, type: NAVIGATOR, properties: { [NAVIGATOR_SETTINGS]: { ...settings, ...initialView } },
  }));
  const nested = { type: NAVIGATOR, properties: { [NAVIGATOR_SETTINGS]: { target: original[0].target, left: 100 } } };
  const wrapper = { type: "Subgraph", properties: {}, subgraph: { nodes: [nested] } };
  const graph = { nodes: [{ id: 1, type: "EmptyImage" }, ...buttons, wrapper] };
  saveNavigatorPoint(graph, { id: "overview", name: "Overview", x: 10, y: 20 });
  const view = { left: -12, top: 40, zoom: null };
  assert.equal(syncNavigatorView(graph, buttons[0], view), 1);
  assert.equal(syncNavigatorView(graph, buttons[2], view), 0);
  assert.deepEqual(buttons.map(navigatorSettings), original.map((settings, index) => ({
    ...settings, ...(index < 2 ? view : initialView),
  })));
  syncNavigatorView(graph, buttons[2], { left: -4, top: 18, zoom: 137.5 }, { includeSingle: true });
  assert.deepEqual(navigatorSettings(buttons[2]), { ...original[2], left: -4, top: 18, zoom: 137.5 });
  assert.equal(navigatorSettings(nested).left, 100);
  assert.deepEqual(wrapper.properties, {});
});

test("NavigatorX shares a shortcut while preserving each button's view", () => {
  const refiner = { id: 1, type: "EmptyImage" };
  const output = { id: 2, type: "PreviewImage" };
  const [overview, closeup, other] = [3, 4, 5].map((id) => ({ id, type: NAVIGATOR, properties: {} }));
  const graph = { nodes: [refiner, output, overview, closeup, other] };
  const target = targetRef(refiner);

  assert.equal(saveNavigatorSettings(graph, overview, { target, shortcut: "0", left: 24, zoom: 75 }), "");
  assert.equal(saveNavigatorSettings(graph, closeup, { target, shortcut: "3", left: 10, zoom: 160, primary: true }), "");
  assert.equal(navigatorSettings(overview).shortcut, "3");
  assert.equal(navigatorSettings(overview).zoom, 75);
  assert.equal(navigatorGroups(graph).get("1").view, closeup);
  const groups = navigatorGroups(graph);
  assert.deepEqual([...unavailableNavigatorShortcuts(groups, groups.get("1"), overview)], []);
  assert.deepEqual([...unavailableNavigatorShortcuts(groups, undefined, other)], ["3"]);

  assert.match(saveNavigatorSettings(graph, other, { target: targetRef(output), shortcut: "3" }), /already assigned/);
  assert.equal(other.properties[NAVIGATOR_SETTINGS], undefined);
  graph.nodes = graph.nodes.filter((node) => node !== closeup);
  assert.equal(navigatorGroups(graph).get("1").view, overview);
  assert.equal(navigatorGroups(graph).get("1").shortcut, "3");

  graph.nodes = graph.nodes.filter((node) => node !== refiner);
  assert.equal(navigatorGroups(graph).size, 0);
});

test("NavigatorX applies screen-pixel margins at fixed or current zoom", () => {
  const bounds = [400, 600, 100, 100];
  const canvas = { scale: 0.5, min_scale: 0.1, max_scale: 2 };
  assert.deepEqual(navigatorViewport(bounds, {}, canvas), { scale: 0.5, offset: [-352, -552] });
  assert.deepEqual(navigatorViewport(bounds, { left: 0, top: 100, zoom: 400 }, canvas), {
    scale: 2, offset: [-400, -550],
  });
  assert.deepEqual(navigatorViewport(bounds, { left: 0, top: 0, zoom: 100 }, canvas, [56, 124]), {
    scale: 1, offset: [-344, -476],
  });
  assert.deepEqual(navigatorViewport(bounds, { left: -80, top: -40, zoom: 200 }, canvas, [56, 124]), {
    scale: 2, offset: [-412, -558],
  });
  const captured = captureNavigatorView(bounds, { scale: 1.375, offset: [-450, -550] }, [56, 124]);
  assert.deepEqual(captured, { left: -124.75, top: -55.25, zoom: 137.5 });
  assert.deepEqual(navigatorViewport(bounds, captured, canvas, [56, 124]), {
    scale: 1.375, offset: [-450, -550],
  });
});

test("NavigatorX distinguishes groups and nodes with the same saved ID", () => {
  const node = { id: 1, type: "EmptyImage" };
  const group = { id: 1, title: "Stage 1" };
  const nodeButton = { id: 2, type: NAVIGATOR, properties: {} };
  const groupButton = { id: 3, type: NAVIGATOR, properties: {} };
  const graph = { nodes: [node, nodeButton, groupButton], _groups: [group] };
  const [nodeChoice, groupChoice] = navigatorTargets(graph);

  assert.equal(resolveNavigatorTarget(graph, nodeChoice.ref), node);
  assert.equal(resolveNavigatorTarget(graph, groupChoice.ref), group);
  assert.equal(saveNavigatorSettings(graph, nodeButton, { target: nodeChoice.ref, shortcut: "1" }), "");
  assert.match(saveNavigatorSettings(graph, groupButton, { target: groupChoice.ref, shortcut: "1" }), /already assigned/);
  assert.equal(saveNavigatorSettings(graph, groupButton, { target: groupChoice.ref, shortcut: "2" }), "");
  assert.equal(navigatorGroups(graph).get(navigatorTargetKey(groupChoice.ref)).view, groupButton);
  assert.equal(navigatorGroups(graph).get(navigatorTargetKey(nodeChoice.ref)).view, nodeButton);

  graph._groups = [];
  assert.equal(resolveNavigatorTarget(graph, groupChoice.ref), null);
  assert.equal(resolveNavigatorTarget(graph, nodeChoice.ref), node);
});

test("NavigatorX stores canvas points as workflow metadata with stable target IDs", () => {
  const button = { id: 2, type: NAVIGATOR, properties: {} };
  const graph = { nodes: [button], extra: { unrelated: true } };
  saveNavigatorPoint(graph, { id: "stage-2", name: "Stage 2", x: -224.5, y: 674 });

  const [{ target, ref }] = navigatorTargets(graph);
  assert.deepEqual(navigatorTargetBounds(target, ref), [-224.5, 674, 0, 0]);
  assert.equal(saveNavigatorSettings(graph, button, { target: ref, shortcut: "4", zoom: 125 }), "");
  saveNavigatorPoint(graph, { ...target, name: "Stage 2 Overview" });

  const loaded = JSON.parse(JSON.stringify(graph));
  const group = navigatorGroups(loaded).get(navigatorTargetKey(ref));
  assert.equal(group.shortcut, "4");
  assert.equal(targetName(group.target), "Stage 2 Overview");
  assert.equal(loaded.nodes.length, 1);
  assert.equal(loaded.extra.unrelated, true);
  assert.equal(resolveNavigatorTarget({ nodes: [] }, ref), null);

  saveNavigatorPoint(loaded, { id: "stage-1", name: "Stage 1", x: 10, y: 20 });
  removeNavigatorPoint(loaded, "stage-2");
  assert.equal(resolveNavigatorTarget(loaded, ref), null);
  assert.equal(loaded.nodes.length, 1);
  assert.deepEqual(navigatorSettings(loaded.nodes[0]).target, ref);
  assert.equal(navigatorTargets(loaded)[0].target.name, "Stage 1");
  assert.equal(loaded.extra.unrelated, true);
});
