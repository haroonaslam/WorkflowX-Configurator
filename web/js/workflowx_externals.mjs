import { graphNodes } from "./key_config_graph.mjs";

export const EXTERNALS_NODE = "WorkflowXPromptExternals";
export const PRESETS_NODE = "WorkflowXPromptExternalsPresets";
export const isExternalProvider = node => node?.type === EXTERNALS_NODE || node?.type === PRESETS_NODE;
export const EXTERNAL_VALUES = "workflowx_external_values";
export const REFERENCE_SETTINGS = "workflowx_assembler_references";
export const ADVANCED_ASSEMBLER = "WorkflowXPromptAssemblerXAdvanced";

export function syncExternalFields(graph) {
  const nodes = graphNodes(graph);
  const keysBySource = new Map();
  for (const node of nodes) {
    if (node.type !== ADVANCED_ASSEMBLER) continue;
    const settings = node.properties?.[REFERENCE_SETTINGS];
    if (!settings?.externalSource) continue;
    let keys = keysBySource.get(settings.externalSource);
    if (!keys) keysBySource.set(settings.externalSource, keys = new Set());
    for (const key of settings.externalKeys ?? []) keys.add(key);
  }
  for (const node of nodes) {
    if (!isExternalProvider(node)) continue;
    const keys = [...(keysBySource.get(String(node.id)) ?? [])];
    const old = node.properties[EXTERNAL_VALUES] ?? [];
    if (keys.length !== old.length || keys.some((key, i) => key !== old[i].key)) {
      const values = new Map(old.map(row => [row.key, row]));
      node.properties[EXTERNAL_VALUES] = keys.map(key => values.get(key) ?? { key, value: "" });
    }
    node.refreshExternalFields?.();
  }
}

let externalFieldId = 0;

export function registerExternalNode(changeGraph, openPicker) {
  const { LiteGraph, LGraphNode } = globalThis;
  class PromptXExternals extends LGraphNode {
    static title = "PromptX Externals";
    isVirtualNode = true;

    constructor() {
      super(new.target.title);
      const withPresets = new.target === PresetExternals;
      this.properties[EXTERNAL_VALUES] = [];
      const container = document.createElement("div");
      container.className = "workflowx-external-fields";
      for (const event of ["pointerdown", "pointerup", "click", "wheel"]) {
        container.addEventListener(event, e => e.stopPropagation());
      }
      container.addEventListener("keydown", e => e.stopPropagation());
      this.addDOMWidget("external_fields", "custom", container, {
        serialize: false, hideOnZoom: false, margin: 4, getMinHeight: () => 44,
      });
      const fields = new Map();
      this.refreshExternalFields = () => {
        const rows = this.properties[EXTERNAL_VALUES];
        const keys = new Set(rows.map(row => row.key));
        for (const [key, field] of fields) {
          if (!keys.has(key)) { field.remove(); fields.delete(key); }
        }
        if (!rows.length) {
          container.textContent = "Choose this node in Reference Settings → Externals to add fields.";
          return;
        }
        if (!fields.size) container.replaceChildren();
        for (const [index, row] of rows.entries()) {
          const key = row.key;
          let field = fields.get(key);
          if (!field) {
            field = document.createElement("div");
            field.className = "wx-external-row";
            const label = document.createElement("label");
            label.textContent = key;
            field.append(label);
            const input = document.createElement("textarea");
            input.rows = 1;
            input.id = "wx-external-" + String(++externalFieldId);
            label.htmlFor = input.id;
            input.addEventListener("input", () => {
              changeGraph(this, () => {
                const values = this.properties[EXTERNAL_VALUES];
                this.properties[EXTERNAL_VALUES] = values.map(item =>
                  item.key === key ? { ...item, value: input.value } : item);
              });
            });
            if (withPresets) {
              field.classList.add("wx-external-preset-row");
              const gear = document.createElement("button");
              gear.type = "button";
              gear.textContent = "⚙";
              gear.title = "Choose preset for " + key;
              gear.setAttribute("aria-label", gear.title);
              gear.onclick = () => {
                const rows = this.properties[EXTERNAL_VALUES];
                const current = rows.find(item => item.key === key);
                if (!current) return;
                openPicker(key, current, (fileId, entry) => {
                  if (!this.graph) return;
                  changeGraph(this, () => {
                    this.properties[EXTERNAL_VALUES] = this.properties[EXTERNAL_VALUES].map(item => {
                      if (item.key !== key) return item;
                      return { ...item, fileId, entryId: entry?.id ?? null, value: entry?.text ?? item.value };
                    });
                    this.refreshExternalFields();
                  });
                });
              };
              const heading = document.createElement("div");
              heading.className = "wx-external-preset-heading";
              heading.append(label, gear);
              field.append(heading);
            }
            field.append(input);
            fields.set(key, field);
          }
          const input = field.lastElementChild;
          if (input.value !== row.value) input.value = row.value;
          if (container.children[index] !== field) container.insertBefore(field, container.children[index] ?? null);
        }
      };
      this.setSize([280, 190]);
    }

    onAdded() {
      // Defer until all nodes in a restored graph have been configured.
      setTimeout(() => { if (this.graph) syncExternalFields(this.graph); }, 0);
    }

    onConfigure() {
      this.refreshExternalFields();
    }
  }
  class PresetExternals extends PromptXExternals {
    static title = "PromptX Externals (Presets)";
  }
  LiteGraph.registerNodeType(PRESETS_NODE, PresetExternals);
  PresetExternals.category = "WorkflowX/Prompting";
  LiteGraph.registerNodeType(EXTERNALS_NODE, PromptXExternals);
  PromptXExternals.category = "WorkflowX/Prompting";
}
