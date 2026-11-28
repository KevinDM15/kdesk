// Folders in the Files tree show what changed inside them.
import test from "node:test";
import assert from "node:assert/strict";
import { folderMarks } from "../../.config/herdr-app/mods/omarchy-files/gitfolders.js";

test("every folder above a changed file is marked", () => {
  const f = folderMarks({ "/r/src/app/main.js": "M" });
  assert.equal(f["/r/src/app"], "M");
  assert.equal(f["/r/src"], "M");
  assert.equal(f["/r"], "M");
  assert.equal(f["/r/src/app/main.js"], undefined);
});

test("an untracked folder (git writes it with a trailing slash) is marked itself", () => {
  const f = folderMarks({ "/r/new/": "A" });
  assert.equal(f["/r/new"], "A");
  assert.equal(f["/r"], "A");
});

test("a folder takes the one kind of change inside it, conflicts first, else modified", () => {
  const f = folderMarks({ "/r/a/x": "A", "/r/a/y": "A", "/r/b/x": "A", "/r/b/y": "D", "/r/c/x": "M", "/r/c/y": "U" });
  assert.equal(f["/r/a"], "A");
  assert.equal(f["/r/b"], "M");
  assert.equal(f["/r/c"], "U");
  assert.equal(f["/r"], "U");
});

test("nothing changed, nothing marked", () => {
  assert.deepEqual(folderMarks({}), {});
});
