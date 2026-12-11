import { BRAND, MAX_ROWS, MP_OPTIONS, RATIO_OPTIONS, STEPS, dimensions, rowLabel, moveRow,
  activeGroup, effectiveRow, newRatio, newRow, orientedRatio, parseRatio, setSyncMP, validMP, validPixels } from "./sizes_x_state.mjs";

export function element(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

export function button(text, title, click) {
  const el = element("button", text);
  el.type = "button";
  el.title = title;
  el.setAttribute("aria-label", title);
  el.onclick = click;
  return el;
}

function select(label, entries, value) {
  const el = element("select");
  el.setAttribute("aria-label", label);
  for (const [key, text] of entries) el.add(new Option(text, key));
  el.value = String(value);
  return el;
}

function field(label, value, validate, update) {
  const el = element("input");
  el.value = String(value);
  el.title = label;
  el.setAttribute("aria-label", label);
  el.oninput = () => {
    const valid = validate(el.value.trim());
    el.setAttribute("aria-invalid", String(!valid));
    if (valid) update(el.value.trim());
  };
  el.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); el.blur(); } };
  return el;
}

function sizeFields(row, state, onEdit) {
  const values = element("div");
  const preview = element("output");
  const refresh = () => { preview.value = dimensions(row, state).join(" × "); };
  const edited = () => { refresh(); onEdit(); };
  if (row.exact) {
    for (const key of ["width", "height"]) {
      const input = field("Exact " + key, row[key], validPixels, v => { row[key] = Number(v); edited(); });
      input.inputMode = "numeric";
      if (key === "height") values.append("×");
      values.append(input);
    }
  } else {
    const custom = !MP_OPTIONS.includes(row.mp);
    const mp = select("Total megapixels", [...MP_OPTIONS.map(n => [n, n + "MP"]), ["custom", "Custom MP"]], custom ? "custom" : row.mp);
    const manual = field("Custom megapixels", row.mp, validMP, v => { row.mp = Number(v); edited(); });
    manual.hidden = !custom;
    manual.inputMode = "decimal";
    mp.onchange = () => {
      manual.hidden = mp.value !== "custom";
      if (!manual.hidden) { manual.focus(); manual.select(); return; }
      row.mp = Number(mp.value);
      manual.value = mp.value;
      manual.removeAttribute("aria-invalid");
      edited();
    };
    const ratio = field("Aspect ratio", row.ratio, v => Boolean(parseRatio(v)), v => {
      row.ratio = parseRatio(v).join(":");
      edited();
    });
    ratio.setAttribute("list", "wx-sizes-ratios");
    values.append(mp, manual, ratio);
  }
  refresh();
  values.append(preview);
  values.className = "wx-size-fields";
  return values;
}

export function openSettings(state, commit, accent, saveDefault) {
  const dialog = element("dialog");
  dialog.className = "wx-sizes-settings";
  dialog.setAttribute("aria-label", "Sizes X settings");
  const header = element("header");
  header.append(element("strong", "Sizes X settings"), button("×", "Close settings", () => dialog.close()));
  const body = element("section");
  const list = element("div");
  const suggestions = element("datalist");
  suggestions.id = "wx-sizes-ratios";
  for (const ratio of RATIO_OPTIONS) suggestions.append(new Option(ratio));
  const footer = element("footer");
  const composer = element("div");
  composer.className = "wx-size-composer";
  const tabs = element("nav");
  tabs.className = "wx-sizes-tabs";
  tabs.setAttribute("aria-label", "Size selection mode");
  dialog.append(header, tabs, composer, body, footer);
  body.append(suggestions, list);
  let dragged = null;
  let editing = null;
  const presetDraft = newRow();
  const ratioDraft = newRatio();
  const ratioMode = () => state.mode === "ratios";
  const group = () => activeGroup(state);
  const draft = () => ratioMode() ? ratioDraft : presetDraft;
  const labelFor = row => ratioMode() ? orientedRatio(row, state) : rowLabel(row, state);
  const pixelsFor = row => dimensions(effectiveRow(row, state), state).join(" × ");
  function fields(row, onEdit) {
    if (!ratioMode()) return sizeFields(row, state, onEdit);
    const input = field("Aspect ratio", orientedRatio(row, state), v => Boolean(parseRatio(v)), v => {
      row.ratio = parseRatio(v).join(":");
      onEdit();
    });
    input.setAttribute("list", suggestions.id);
    return input;
  }
  const mode = select("New size type", [["preset", "MP + ratio"], ["exact", "Exact size"]], "preset");
  const entry = element("div");
  function checkDraft() {
    const invalid = entry.querySelector('input[aria-invalid="true"]:not([hidden])');
    add.disabled = Boolean(invalid) || group().rows.length >= MAX_ROWS;
  }
  function renderDraft() {
    entry.replaceChildren(fields(draft(), checkDraft));
    checkDraft();
  }
  mode.onchange = () => {
    presetDraft.exact = mode.value === "exact";
    renderDraft();
  };
  entry.addEventListener("input", checkDraft);
  entry.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.isComposing && !e.ctrlKey && !e.metaKey) add.click();
  });

  function changed() {
    commit();
    renderRows();
  }
  function renderRows() {
    list.replaceChildren();
    checkDraft();
    common.disabled = group().rows.length >= MAX_ROWS;
    for (const [index, row] of group().rows.entries()) {
      const line = element("div");
      line.className = "wx-size-editor";
      const controls = element("div");
      const grip = element("span", "⠿");
      grip.title = "Drag to reorder";
      grip.draggable = true;
      grip.ondragstart = e => { dragged = index; e.dataTransfer.setData("text/plain", String(index)); };
      grip.ondragend = () => { dragged = null; };
      line.ondragover = e => { if (dragged !== null) e.preventDefault(); };
      line.ondrop = e => {
        if (dragged === null) return;
        e.preventDefault();
        moveRow(group(), dragged, index);
        dragged = null;
        changed();
      };
      const star = button(row.star ? "★" : "☆", "Favourite", () => { row.star = !row.star; changed(); });
      star.setAttribute("aria-pressed", String(row.star));
      const remove = button("×", "Remove size", () => {
        const selected = group().rows[group().selected];
        group().rows.splice(index, 1);
        group().selected = selected === row ? Math.min(index, group().rows.length - 1) : group().rows.indexOf(selected);
        changed();
      });
      remove.disabled = group().rows.length === 1;
      const summary = button(labelFor(row), "Edit size", () => {
        editing = editing === row ? null : row;
        renderRows();
      });
      summary.className = "wx-size-summary";
      summary.setAttribute("aria-expanded", String(editing === row));
      const pixels = element("small", pixelsFor(row));
      summary.append(pixels);
      controls.append(grip, summary, star, remove);
      line.append(controls);
      if (editing === row) {
        line.append(fields(row, () => {
          summary.firstChild.textContent = labelFor(row);
          pixels.textContent = pixelsFor(row);
          commit();
        }));
      }
      list.append(line);
    }
  }
  const add = button("+ Add size", "Add a size", () => {
    if (group().rows.length >= MAX_ROWS) return;
    group().rows.push({ ...draft() });
    editing = null;
    group().selected = group().rows.length - 1;
    changed();
    list.lastElementChild.scrollIntoView({ block: "nearest" });
  });
  const common = button("Add common sizes", "Add common square sizes from 512 to 2048 pixels", () => {
    const existing = new Set(group().rows.map(row => dimensions(row, { snap: 0 }).join("x")));
    for (const side of [512, 768, 1024, 1280, 1536, 2048]) {
      if (group().rows.length < MAX_ROWS && !existing.has(side + "x" + side)) group().rows.push(newRow((side / 1024) ** 2));
    }
    changed();
  });
  const snap = select("Snap size", STEPS.map(n => [n, n || "Off"]), state.snap);
  snap.onchange = () => {
    state.snap = Number(snap.value);
    if (!ratioMode()) entry.querySelector("output").value = pixelsFor(presetDraft);
    changed();
  };
  const colour = element("input");
  colour.type = "color";
  colour.value = accent();
  colour.setAttribute("aria-label", "Accent colour");
  colour.oninput = () => { state.accent = colour.value; commit(); };
  const reset = button("Reset colour", "Reset to corporate blue", () => {
    state.accent = colour.value = BRAND;
    commit();
  });
  const save = button("Colour as default", "Use this colour for new Sizes X nodes", async () => {
    try { await saveDefault(accent()); save.textContent = "Default saved"; }
    catch { save.textContent = "Could not save default"; }
  });
  const actions = element("div");
  const heading = element("div");
  const title = element("strong");
  heading.append(title, mode, add);
  const sync = element("input");
  sync.type = "checkbox";
  const syncLabel = element("label");
  syncLabel.append(sync, " Sync MP between portrait and landscape");
  sync.checked = state.syncMP;
  sync.onchange = () => { setSyncMP(state, sync.checked); changed(); };
  actions.append(common, "Snap", snap);
  composer.append(heading, entry, actions, syncLabel);
  for (const [key, text] of [["presets", "Size presets"], ["ratios", "Aspect ratios"]]) {
    const tab = button(text, text, () => {
      if (state.mode === key) return;
      state.mode = key;
      editing = dragged = null;
      commit();
      showMode();
    });
    tab.dataset.mode = key;
    tabs.append(tab);
  }
  function showMode() {
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.dataset.mode === state.mode));
    title.textContent = ratioMode() ? "Add ratio" : "Add size";
    add.textContent = ratioMode() ? "+ Add ratio" : "+ Add size";
    add.setAttribute("aria-label", ratioMode() ? "Add a ratio" : "Add a size");
    add.title = add.getAttribute("aria-label");
    mode.hidden = common.hidden = ratioMode();
    syncLabel.hidden = !ratioMode();
    renderDraft();
    renderRows();
  }
  const colours = element("div");
  colours.append(colour, reset, save, button("Done", "Done", () => dialog.close()));
  footer.append(colours);
  showMode();
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.onclick = e => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    }
  };
  dialog.onkeydown = e => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); };
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
