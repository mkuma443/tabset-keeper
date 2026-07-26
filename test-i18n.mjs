import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

const manifest = await readJson("./manifest.json");
const english = await readJson("./_locales/en/messages.json");
const japanese = await readJson("./_locales/ja/messages.json");
const popupHtml = await readFile("./popup.html", "utf8");
const popupJs = await readFile("./popup.js", "utf8");

assert.equal(manifest.default_locale, "en");
assert.equal(manifest.version, "0.3.1");
assert.match(manifest.name, /^__MSG_[A-Za-z0-9_]+__$/);
assert.match(manifest.description, /^__MSG_[A-Za-z0-9_]+__$/);
assert.match(manifest.action.default_title, /^__MSG_[A-Za-z0-9_]+__$/);

assert.deepEqual(
  Object.keys(japanese).sort(),
  Object.keys(english).sort(),
  "English and Japanese locale files must contain the same keys."
);

for (const [key, entry] of Object.entries(english)) {
  assert.equal(typeof entry.message, "string", `Missing English message: ${key}`);
  assert.ok(entry.message.length > 0, `Empty English message: ${key}`);
  assert.equal(typeof japanese[key].message, "string", `Missing Japanese message: ${key}`);
  assert.ok(japanese[key].message.length > 0, `Empty Japanese message: ${key}`);
}

const referencedKeys = new Set();
for (const match of popupHtml.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) {
  referencedKeys.add(match[1]);
}
for (const match of popupJs.matchAll(/\bt\("([^"]+)"/g)) {
  referencedKeys.add(match[1]);
}
for (const value of [
  manifest.name,
  manifest.description,
  manifest.action.default_title
]) {
  referencedKeys.add(value.slice("__MSG_".length, -2));
}

for (const key of referencedKeys) {
  assert.ok(english[key], `Referenced localization key is missing: ${key}`);
}

console.log("i18n tests passed");
