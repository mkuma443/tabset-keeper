import assert from "node:assert/strict";
import {
  cleanName,
  findSetByName,
  makeRestorePlan,
  removeTabsAtIndexes,
  resolveSelectedSetId,
  uniqueCopyName,
  uniqueNumberedName
} from "./core.mjs";

assert.equal(cleanName("  いつもの   仕事  "), "いつもの 仕事");

const sets = [
  { id: "1", name: "いつもの仕事" },
  { id: "2", name: "いつもの仕事 のコピー" }
];
assert.equal(findSetByName(sets, "いつもの仕事")?.id, "1");
assert.equal(
  uniqueCopyName(sets, "いつもの仕事", "のコピー"),
  "いつもの仕事 のコピー 2"
);
assert.equal(uniqueCopyName([], "Daily work"), "Daily work copy");
assert.equal(
  uniqueNumberedName(
    [{ name: "タブセット1" }, { name: "タブセット3" }],
    (number) => `タブセット${number}`
  ),
  "タブセット2"
);
assert.equal(
  uniqueNumberedName(
    [{ name: "Tab Set 1" }, { name: "tab set 2" }],
    (number) => `Tab Set ${number}`
  ),
  "Tab Set 3"
);
assert.equal(resolveSelectedSetId(sets, "2"), "2");
assert.equal(resolveSelectedSetId(sets, "missing"), "1");
assert.equal(resolveSelectedSetId([], "missing"), null);

const saved = [
  { url: "https://example.com/a", pinned: true },
  { url: "https://example.com/a", pinned: false },
  { url: "https://example.com/b", pinned: false }
];
const current = [
  { id: 10, url: "https://example.com/a", index: 0 },
  { id: 11, url: "https://example.com/extra", index: 1 }
];
const plan = makeRestorePlan(saved, current);

assert.equal(plan.matches[0].currentTab.id, 10);
assert.equal(plan.matches[1].currentTab, null);
assert.equal(plan.matches[2].currentTab, null);
assert.deepEqual(plan.extraTabs.map((tab) => tab.id), [11]);

const tabsAfterRemoval = removeTabsAtIndexes(
  [
    { url: "https://example.com/0" },
    { url: "https://example.com/1" },
    { url: "https://example.com/2" },
    { url: "https://example.com/3" }
  ],
  [1, 3, 3, -1, 99]
);
assert.deepEqual(
  tabsAfterRemoval.map((tab) => tab.url),
  ["https://example.com/0", "https://example.com/2"]
);

console.log("core tests passed");
