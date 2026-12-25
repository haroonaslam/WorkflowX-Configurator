import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const TYPE = "WorkflowX_PromptPauseX";
const ROUTE = "/workflowx_configurator/prompt_pause";
const editors = new Map();
const pauses = new Map();

function post(action, data) {
  return api.fetchApi(ROUTE + "/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

function refresh() {
  const graph = app.rootGraph ?? app.graph;
  const active = new Map();
  for (const pause of pauses.values()) {
    if (pause.workflow && pause.workflow !== String(graph?.id)) continue;
    let scope = graph;
    let target;
    for (const id of pause.node.split(":")) {
      target = scope?.getNodeById(id) ?? scope?.getNodeById(Number(id));
      scope = target?.subgraph;
    }
    if (target) active.set(target, pause);
  }
  for (const [node, show] of editors) {
    show(active.get(node));
  }
}

let recovery;
function recover() {
  clearTimeout(recovery);
  recovery = setTimeout(async () => {
    if (!api.clientId || !editors.size) return;
    try {
      await post("recover", { client_id: api.clientId });
    } catch (error) {
      console.warn("Prompt PauseX could not reconnect", error);
    }
  }, 100);
}

function attach(node) {
  if (editors.has(node)) return;
  const root = document.createElement("div");
  root.style.cssText = "box-sizing:border-box;display:flex;flex-direction:column;gap:7px;height:100%;padding:6px;color:var(--input-text,#ddd);font:13px system-ui";
  const text = document.createElement("textarea");
  text.placeholder = "Incoming text will appear here when the run pauses.";
  text.setAttribute("aria-label", "Prompt to review");
  text.style.cssText = "box-sizing:border-box;width:100%;flex:1;min-height:0;resize:none;padding:9px;border-radius:6px;border:1px solid #687789;background:var(--comfy-input-bg,#20252c);color:inherit;font:14px/1.45 system-ui";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  root.append(text, status);
  for (const event of ["pointerdown", "keydown", "keyup", "wheel"]) {
    root.addEventListener(event, e => e.stopPropagation());
  }

  let current, dialog;
  function inlineVisible() {
    const box = text.getBoundingClientRect();
    return text.isConnected && box.width > 0 && box.height > 0 &&
      (text.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true);
  }

  function review() {
    if (!current || current.sending || dialog) return;
    const modal = document.createElement("dialog");
    modal.style.cssText = "position:fixed;inset:0;margin:auto;width:min(620px,85vw);padding:18px;border:1px solid #64748b;border-radius:10px;background:#20252c;color:white";
    modal.setAttribute("aria-label", "Review prompt");
    const title = document.createElement("strong");
    title.textContent = "Prompt PauseX · Review text";
    const field = text.cloneNode();
    field.style.cssText += ";display:block;height:35vh;margin:14px 0";
    field.value = current.draft;
    field.readOnly = false;
    field.addEventListener("input", () => { text.value = current.draft = field.value; });
    const button = document.createElement("button");
    button.textContent = "▶ Resume";
    button.style.cssText = "float:right;background:#2164af;color:white;border:0;border-radius:6px;padding:8px 18px;cursor:pointer";
    button.onclick = submit;
    modal.addEventListener("keydown", event => event.stopPropagation());
    modal.onclose = () => {
      if (dialog === modal) dialog = null;
      modal.remove();
    };
    modal.append(title, field, button);
    document.body.append(modal);
    dialog = modal;
    modal.showModal();
    field.focus();
  }

  // Keep the action on the canvas even when ComfyUI hides its DOM overlay.
  const resume = node.addWidget("button", "▶ Resume", "", () => {
    if (inlineVisible()) submit();
    else review();
  }, { serialize: false });
  resume.tooltip = "Continue this run with the edited text. The source prompt stays unchanged.";
  function show(pause) {
    if (current !== pause) {
      dialog?.close();
      if (pause) {
        text.value = pause.draft;
        requestAnimationFrame(() => {
          if (current === pause && !inlineVisible()) review();
        });
      }
    }
    current = pause;
    const editable = Boolean(pause && !pause.sending);
    text.readOnly = !editable;
    resume.disabled = !editable;
    if (dialog) {
      dialog.querySelector("textarea").readOnly = !editable;
      dialog.querySelector("button").disabled = !editable;
    }
    status.textContent = pause?.sending ? "Resuming…" : pause ? "Paused · Review text" : "Waiting for input";
    node.setDirtyCanvas(true, true);
  }
  text.addEventListener("input", () => {
    if (current) current.draft = text.value;
  });
  async function submit() {
    const pause = current;
    if (!pause || pause.sending) return;
    pause.sending = true;
    refresh();
    try {
      const response = await post("resume", { token: pause.token, text: pause.draft });
      if (!response.ok && response.status !== 409) throw new Error("Resume failed");
      pauses.delete(pause.token);
      refresh();
    } catch {
      pause.sending = false;
      refresh();
      if (current === pause) status.textContent = "Couldn’t resume · Try again";
    }
  }

  const widget = node.addDOMWidget("prompt_review", "div", root, {
    serialize: false, hideOnZoom: false, getMinHeight: () => 125, margin: 6,
  });
  widget.computeLayoutSize = () => ({ minHeight: 125, minWidth: 230 });
  node.setSize([360, 245]);
  editors.set(node, show);
  const removed = node.onRemoved;
  node.onRemoved = function (...args) {
    dialog?.close();
    editors.delete(node);
    return removed?.apply(this, args);
  };
  refresh();
}

api.addEventListener("workflowx.prompt_pause", ({ detail }) => {
  if (detail.active) {
    for (const token of pauses.keys()) if (!detail.active.includes(token)) pauses.delete(token);
  } else if (!detail.waiting) pauses.delete(detail.token);
  else if (!pauses.has(detail.token)) pauses.set(detail.token, { ...detail, draft: detail.text });
  refresh();
});
api.addEventListener("reconnected", recover);
app.registerExtension({
  name: "WorkflowX.PromptPauseX",
  beforeRegisterNodeDef(type, data) {
    if (data.name !== TYPE) return;
    const created = type.prototype.onNodeCreated;
    type.prototype.onNodeCreated = function (...args) {
      const result = created?.apply(this, args);
      attach(this);
      return result;
    };
  },
  loadedGraphNode(node) {
    if (node.comfyClass === TYPE) {
      attach(node);
      refresh();
      recover();
    }
  },
});
