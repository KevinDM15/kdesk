// The toolbar's Restore button runs tools/reapply.py and turns its report into one notification.
import test from "node:test";
import assert from "node:assert/strict";
import { restoreSummary, needsRestore } from "../../.config/herdr-app/mods/omarchy-toolbar/restore.js";

const report = (...rows) => rows.map(([label, status]) => `${label.padEnd(40)}  ${status}`).join("\n") + "\n";

test("files brought back are counted and named", () => {
  const out = report(["overlay: layouts/omarchy.json", "RESTORED"], ["overlay: mods/omarchy-x/main.js", "MERGED with upstream's changes"],
    ["tabs: buttons", "APPLIED"], ["files: menu", "already applied"]);
  const s = restoreSummary(out, 0);
  assert.equal(s.level, "success");
  assert.equal(s.title, "Restored 3 customizations");
  assert.match(s.body, /layouts\/omarchy\.json/);
  assert.match(s.body, /tabs: buttons/);
});

test("nothing to do says so", () => {
  const s = restoreSummary(report(["tabs: buttons", "already applied"]), 0);
  assert.equal(s.level, "info");
  assert.equal(s.title, "Everything is already in place");
});

test("a file that needs a hand merge is an error naming it", () => {
  const out = report(["overlay: mods/omarchy-x/main.js", "UPSTREAM CHANGED: merge by hand, see mods/omarchy-x/main.js.reapply-conflict"],
    ["overlay: layouts/omarchy.json", "RESTORED"]);
  const s = restoreSummary(out, 1);
  assert.equal(s.level, "error");
  assert.equal(s.title, "1 customization needs a hand merge");
  assert.match(s.body, /omarchy-x\/main\.js/);
});

test("the script failing to run is an error with its output", () => {
  const s = restoreSummary("", 2, "python3: can't open file");
  assert.equal(s.level, "error");
  assert.match(s.body, /can't open file/);
});

test("the dot shows when an update was applied after the last restore", () => {
  assert.equal(needsRestore({ sha: "b" }, "a"), true);
  assert.equal(needsRestore({ sha: "b" }, "b"), false);
  assert.equal(needsRestore(null, "a"), false);
  assert.equal(needsRestore({ sha: "b" }, null), true);
});
