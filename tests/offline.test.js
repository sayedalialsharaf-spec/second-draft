// Checks the files that let AI313 be installed and work offline.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
// The list of files the offline helper keeps, read straight from sw.js.
const offlineFiles = () => JSON.parse(read("sw.js").match(/const FILES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, "]"));

test("every file the page loads is kept for offline use", () => {
  const html = read("index.html");
  const loaded = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]).filter((file) => !file.startsWith("data"));
  assert.ok(loaded.length >= 10, `only found ${loaded.length} files in index.html`);
  for (const file of [...loaded, "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs"]) {
    assert.ok(offlineFiles().includes(file), `${file} isn't kept for offline use`);
  }
});

test("every file kept for offline use exists", () => {
  for (const file of offlineFiles().filter((f) => f !== "./")) assert.ok(fs.existsSync(path.join(root, file)), `${file} is missing`);
});

test("the app manifest names the app and has icons that exist", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.name, "AI313");
  assert.equal(manifest.display, "standalone");
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(root, icon.src)), `${icon.src} is missing`);
});

test("the offline helper never keeps what people type, only the app's own files", () => {
  const sw = read("sw.js");
  assert.match(sw, /request\.method !== "GET"/);
  assert.match(sw, /origin !== self\.location\.origin/);
});
