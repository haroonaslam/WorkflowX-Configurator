export const BRAND = "#1F5FA8";
export const MAX_ROWS = 40;
export const MP_OPTIONS = [0.25, 0.5, 1, 2, 4, 8, 16];
export const RATIO_OPTIONS = ["1:1", "2:3", "3:4", "4:5", "5:7", "9:16", "9:21"];
export const STEPS = [0, 8, 16, 32, 64];

export function newRow(mp = 1) {
  return { mp, ratio: "1:1", exact: false, width: 1024, height: 1024, star: false };
}

export function newRatio(ratio = "1:1") {
  return { ratio, mp: 1, landscapeMP: 1, star: false };
}

export function activeGroup(state) {
  return state.mode === "ratios" ? state.ratios : state;
}

export function effectiveRow(row, state) {
  if (state.mode !== "ratios") return row;
  const mp = state.syncMP || state.orientation === "portrait" ? row.mp : row.landscapeMP;
  return { ratio: row.ratio, mp };
}

export function setRatioMP(row, state, mp) {
  if (state.syncMP || state.orientation === "portrait") row.mp = mp;
  if (state.syncMP || state.orientation === "landscape") row.landscapeMP = mp;
}

export function setSyncMP(state, enabled) {
  for (const row of state.ratios.rows) {
    const { mp } = effectiveRow(row, state);
    row.mp = row.landscapeMP = mp;
  }
  state.syncMP = enabled;
}

export function orientedRatio(row, state) {
  return oriented(parseRatio(row.ratio), state).join(":");
}

export function parseRatio(text) {
  const match = /^(\d+)\s*:\s*(\d+)$/.exec(String(text).trim());
  if (!match) return null;
  const axes = match.slice(1).map(Number).sort((a, b) => a - b);
  return axes.every(n => Number.isSafeInteger(n) && n > 0) ? axes : null;
}

export function validMP(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

export function validPixels(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 64 && n <= 16384;
}

export function readState(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { /* Use defaults for damaged workflows. */ }
  const source = Array.isArray(data?.rows) && data.rows.length ? data.rows : [newRow()];
  const rows = source.slice(0, MAX_ROWS).map(row => ({
    mp: validMP(row?.mp) ? Number(row.mp) : 1,
    ratio: parseRatio(row?.ratio)?.join(":") ?? "1:1",
    exact: row?.exact === true,
    width: validPixels(row?.width) ? Number(row.width) : 1024,
    height: validPixels(row?.height) ? Number(row.height) : 1024,
    star: row?.star === true,
  }));
  const ratios = data?.ratios;
  const ratioRows = Array.isArray(ratios?.rows) && ratios.rows.length
    ? ratios.rows.slice(0, MAX_ROWS).map(row => {
      const mp = validMP(row?.mp) ? Number(row.mp) : 1;
      return { ratio: parseRatio(row?.ratio)?.join(":") ?? "1:1", mp,
        landscapeMP: data.syncMP === false && validMP(row?.landscapeMP) ? Number(row.landscapeMP) : mp,
        star: row?.star === true };
    }) : [newRatio()];
  return {
    mode: data?.mode === "ratios" ? "ratios" : "presets", syncMP: data?.syncMP !== false,
    ratios: { rows: ratioRows, selected: Number.isInteger(ratios?.selected) && ratioRows[ratios.selected] ? ratios.selected : 0 },
    rows, selected: Number.isInteger(data?.selected) && rows[data.selected] ? data.selected : 0,
    orientation: data?.orientation === "landscape" ? "landscape" : "portrait",
    batch: Math.min(64, Math.max(1, Math.trunc(data?.batch) || 1)),
    snap: STEPS.includes(data?.snap) ? data.snap : 0,
    accent: /^#[0-9a-f]{6}$/i.test(data?.accent) ? data.accent : "",
    collapsed: data?.collapsed === true,
  };
}

function oriented(axes, state) {
  axes.sort((a, b) => a - b);
  return state.orientation === "landscape" ? axes.reverse() : axes;
}

export function dimensions(row, state) {
  let axes = [row.width, row.height];
  if (!row.exact) {
    const [a, b] = parseRatio(row.ratio);
    const factor = Math.sqrt(a / b);
    const side = Math.sqrt(row.mp) * 1024;
    axes = [side * factor, side / factor];
  }
  const step = state.snap || 1;
  return oriented(axes, state).map(n => Math.round(Math.max(64, Math.min(16384, n)) / step) * step);
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

export function rowLabel(row, state) {
  let axes = parseRatio(row.ratio);
  let mp = row.mp;
  if (row.exact) {
    const divisor = gcd(row.width, row.height);
    axes = [row.width / divisor, row.height / divisor];
    mp = Number((row.width * row.height / 1024 ** 2).toPrecision(3));
  }
  return `${mp}MP ${oriented(axes, state).join(":")}`;
}

export function moveRow(state, from, to) {
  const selected = state.rows[state.selected];
  state.rows.splice(to, 0, state.rows.splice(from, 1)[0]);
  state.selected = state.rows.indexOf(selected);
}
