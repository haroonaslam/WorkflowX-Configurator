import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// ComfyUI warns "Detected import of deprecated legacy API" for these module paths. The frontend exposes the
// same exports on window.comfyAPI, so the extension reads them from there instead of importing the path.
const root = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set([".git", "node_modules", "vendor", "tests"]);
const LEGACY = [
  /extensions\/core\/widgetInputs(?:\.js)?/,
  /scripts\/ui(?:\.js)?["'`]/,
  /scripts\/ui\/components\/button(?:\.js)?/,
];

function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(?:js|mjs)$/.test(entry.name) ? [path] : [];
  });
}

test("no frontend file imports a deprecated ComfyUI legacy API path", () => {
  const found = [];
  for (const file of sources(root)) {
    readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      if (LEGACY.some((pattern) => pattern.test(line))) found.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, []);
});

test("migrated files read the shim exports from window.comfyAPI", () => {
  const expected = {
    "web/js/save_video_x.js": ["window.comfyAPI.widgetInputs"],
    "web/js/workflowx_node_replacer.js": ["window.comfyAPI.ui"],
    "web/js/xflows.js": ["window.comfyAPI.ui", "window.comfyAPI.button"],
    "web/js/xflows_library.js": ["window.comfyAPI.ui", "window.comfyAPI.button"],
  };
  for (const [file, apis] of Object.entries(expected)) {
    const source = readFileSync(join(root, file), "utf8");
    for (const api of apis) assert.ok(source.includes(api), `${file} should use ${api}`);
  }
});
