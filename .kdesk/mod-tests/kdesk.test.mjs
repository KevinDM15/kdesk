// The top bar's kdesk indicator: what `kdesk status` and git say, and what the bar shows.
import test from "node:test";
import assert from "node:assert/strict";
import { parseState, view } from "../../.config/herdr-app/mods/omarchy-kdesk/state.js";

test("changed files and unpushed saves are counted", () => {
  const out = "modified  .config/nvim/init.lua\nnew       .config/herdr-app/mods/x/main.js\ndeleted   .kdesk/old.sh\n--\n2\n";
  assert.deepEqual(parseState(out), { ready: true, changes: 3, ahead: 2 });
});

test("a clean setup has nothing to save", () => {
  assert.deepEqual(parseState("No changes since the last save.\n--\n0\n"), { ready: true, changes: 0, ahead: 0 });
});

test("no kdesk repository on this machine", () => {
  assert.deepEqual(parseState("missing\n"), { ready: false, changes: 0, ahead: 0 });
  assert.deepEqual(parseState(""), { ready: false, changes: 0, ahead: 0 });
});

test("no upstream yet counts as nothing unpushed", () => {
  assert.deepEqual(parseState("modified  a\n--\n\n"), { ready: true, changes: 1, ahead: 0 });
});

test("the bar says what to do", () => {
  assert.deepEqual(view({ ready: true, changes: 0, ahead: 0 }), { text: "saved", tone: "ok", save: false });
  assert.deepEqual(view({ ready: true, changes: 1, ahead: 0 }), { text: "1 change", tone: "warn", save: true });
  assert.deepEqual(view({ ready: true, changes: 4, ahead: 0 }), { text: "4 changes", tone: "warn", save: true });
  assert.deepEqual(view({ ready: true, changes: 0, ahead: 2 }), { text: "2 not pushed", tone: "warn", save: true });
  assert.deepEqual(view({ ready: false, changes: 0, ahead: 0 }), null);
});
