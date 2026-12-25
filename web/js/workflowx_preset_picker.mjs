import { api } from "../../scripts/api.js";

const route = "/workflowx/external-presets";

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function button(text, action, title = text) {
  const el = element("button", text);
  el.type = "button";
  el.title = title;
  el.onclick = action;
  return el;
}

function field(title, input) {
  const label = element("label");
  label.append(element("span", title), input);
  return label;
}

function select(items, selected) {
  const el = element("select");
  for (const [value, title] of items) el.add(new Option(title, value));
  if (items.some(([value]) => value === selected)) el.value = selected;
  return el;
}

function uniqueLabels(items) {
  const counts = new Map();
  for (const item of items) counts.set(item.name, (counts.get(item.name) ?? 0) + 1);
  return items.map(item => [item.id, counts.get(item.name) > 1 ? item.name + " · " + item.id : item.name]);
}

function newId() {
  // getRandomValues also works on a local ComfyUI served over plain HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
}

async function request(path, data, method = data ? "POST" : "GET") {
  const response = await api.fetchApi(path, data ? {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  } : { method, cache: "no-store" });
  if (!response.ok) throw new Error((await response.text()) || response.statusText);
  return response.json();
}

async function thumbnail(file) {
  const image = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 320 / Math.max(image.width, image.height));
    const canvas = element("canvas");
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    image.close();
  }
}

export async function openPresetPicker(key, current, apply) {
  const dialog = element("dialog", undefined, "workflowx-preset-dialog");
  const header = element("header");
  header.append(element("h2", "Presets · " + key), button("Close", () => dialog.close()));
  const body = element("section");
  const error = element("p");
  error.setAttribute("role", "alert");
  dialog.append(header, error, body);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();

  let files = [], file = null, category = "";
  // Serialize dialog actions so a slow read or save cannot overwrite a later choice.
  async function run(action) {
    if (body.inert) return;
    body.inert = true;
    error.textContent = "";
    try { await action(); }
    catch (e) { error.textContent = e.message; }
    finally { body.inert = false; }
  }

  async function load(id) {
    const meta = files.find(item => item.id === id);
    const next = meta ?? files.find(item => item.category === category) ?? files[0];
    file = next ? await request(route + "/" + next.id) : null;
    category = file?.category ?? "";
    browse();
  }

  async function persist(draft) {
    file = await request(route, draft);
    files = files.filter(item => item.id !== file.id);
    files.push({ id: file.id, name: file.name, category: file.category });
    category = file.category;
    browse();
  }

  function choose(entry) {
    apply(file.id, entry);
    dialog.close();
  }

  function browse() {
    body.replaceChildren();
    const bar = element("div", undefined, "wx-preset-bar");
    const categories = [...new Set(files.map(item => item.category))].sort();
    const cat = select(categories.map(name => [name, name]), category);
    cat.onchange = () => run(() => load(files.find(item => item.category === cat.value)?.id));
    const fileSelect = select(uniqueLabels(files.filter(item => item.category === category)
      .sort((a,b) => a.name.localeCompare(b.name))), file?.id);
    fileSelect.onchange = () => run(() => load(fileSelect.value));
    const refresh = button("↻", () => run(async () => {
      files = await request(route);
      await load(file?.id);
    }), "Refresh preset library");
    refresh.setAttribute("aria-label", refresh.title);
    bar.append(field("Category", cat), field("Preset file", fileSelect), refresh, button("New file", () => fileEditor()));
    body.append(bar);
    if (!file) { body.append(element("p", "Create a preset file to add named values.")); return; }
    const actions = element("div", undefined, "wx-preset-actions");
    actions.append(button("Add preset", () => entryEditor()), button("Edit file", () => fileEditor(file)),
      button("Use this file", () => choose(null), "Remember this source and keep the current text"));
    body.append(actions);
    const cards = element("div", undefined, "wx-preset-grid");
    for (const entry of file.entries) {
      const card = element("div", undefined, "wx-preset-card");
      const pick = button("", () => choose(entry), entry.name);
      pick.setAttribute("aria-label", "Use " + entry.name);
      pick.setAttribute("aria-pressed", String(file.id === current.fileId && entry.id === current.entryId));
      const thumb = element("span", undefined, "wx-preset-thumb");
      if (entry.thumbnail) {
        const img = element("img"); img.src = entry.thumbnail; img.alt = ""; thumb.append(img);
      }
      if (entry.thumbnail) pick.append(thumb);
      pick.append(element("strong", entry.name), element("small", entry.text));
      const tools = element("div", undefined, "wx-card-tools");
      tools.append(button("Edit", () => entryEditor(entry), "Edit " + entry.name),
        button("Delete", () => deleteEntry(entry), "Delete " + entry.name));
      card.append(pick, tools);
      cards.append(card);
    }
    body.append(cards);
  }

  function deleteEntry(entry) {
    if (window.confirm('Delete "' + entry.name + '" from "' + file.name + '"?')) {
      run(() => persist({ ...file, entries: file.entries.filter(row => row.id !== entry.id) }));
    }
  }

  function fileEditor(editing) {
    body.replaceChildren();
    const name = element("input"), cat = element("input");
    name.value = editing?.name ?? ""; cat.value = editing?.category ?? category;
    const actions = element("div", undefined, "wx-preset-actions");
    actions.append(button("Save file", () => run(() => persist({
      ...(editing ?? { id: newId(), revision: 0, entries: [] }), name: name.value, category: cat.value,
    }))), button("Cancel", browse));
    if (editing) actions.append(button("Delete file", () => {
      if (!window.confirm('Delete "' + editing.name + '" and all ' + editing.entries.length + ' presets in it?')) return;
      run(async () => {
        await request(route + "/" + editing.id + "?revision=" + editing.revision, null, "DELETE");
        files = files.filter(item => item.id !== editing.id);
        await load();
      });
    }));
    body.append(element("h3", editing ? "Edit preset file" : "New preset file"), field("File name", name), field("Category name", cat), actions);
    name.focus();
  }

  function entryEditor(editing) {
    const draft = editing ? { ...editing } : { id: newId(), name: "", text: "", thumbnail: null };
    body.replaceChildren();
    const name = element("input"), text = element("textarea"), upload = element("input");
    name.value = draft.name; text.value = draft.text; text.rows = 5;
    upload.type = "file"; upload.accept = "image/*";
    const preview = element("img", undefined, "wx-preset-preview");
    preview.alt = "Entry thumbnail";
    const updatePreview = () => {
      preview.hidden = !draft.thumbnail;
      if (draft.thumbnail) preview.src = draft.thumbnail; else preview.removeAttribute("src");
    };
    updatePreview();
    upload.onchange = () => run(async () => {
      if (upload.files[0]) draft.thumbnail = await thumbnail(upload.files[0]);
      updatePreview();
    });
    const actions = element("div", undefined, "wx-preset-actions");
    actions.append(button("Save preset", () => run(() => {
      draft.name = name.value; draft.text = text.value;
      return persist({ ...file, entries: editing
        ? file.entries.map(row => row.id === draft.id ? draft : row) : [...file.entries, draft] });
    })), button("Cancel", browse));
    if (editing) actions.append(button("Delete preset", () => deleteEntry(editing)));
    body.append(element("h3", editing ? "Edit preset" : "New preset"), field("Name tag", name), field("Value", text), field("Thumbnail", upload), preview,
      button("Clear thumbnail", () => { draft.thumbnail = null; upload.value = ""; updatePreview(); }), actions);
    name.focus();
  }

  await run(async () => {
    files = await request(route);
    category = files.find(item => item.category.toLowerCase() === key.replace(/[<>]/g, "").toLowerCase())?.category ?? "";
    await load(current.fileId);
  });
}
