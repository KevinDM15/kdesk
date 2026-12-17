// The top bar's kdesk indicator: what `kdesk status` and git say, and what the bar shows.
import test from "node:test";
import assert from "node:assert/strict";
import { parseState, view } from "../../.config/herdr-app/mods/omarchy-kdesk/state.js";

test("changed files and unpushed saves are counted", () => {
  const out = "modified  .config/nvim/init.lua\nnew       .config/herdr-app/mods/x/main.js\ndeleted   .kdesk/old.sh\n--\n2\n";
  assert.deepEqual(parseState(out), { ready: true, changes: 3, ahead: 2, local: false });
});

test("a clean setup has nothing to save", () => {
  assert.deepEqual(parseState("No changes since the last save.\n--\n0\n"), { ready: true, changes: 0, ahead: 0, local: false });
});

test("no kdesk repository on this machine", () => {
  assert.deepEqual(parseState("missing\n"), { ready: false, changes: 0, ahead: 0 });
  assert.deepEqual(parseState(""), { ready: false, changes: 0, ahead: 0 });
});

test("no upstream yet counts as nothing unpushed", () => {
  assert.deepEqual(parseState("modified  a\n--\n\n"), { ready: true, changes: 1, ahead: 0, local: false });
});

test("the bar says what to do", () => {
  assert.deepEqual(view({ ready: true, changes: 0, ahead: 0 }), { text: "saved", tone: "ok", save: false });
  assert.deepEqual(view({ ready: true, changes: 1, ahead: 0 }), { text: "1 change", tone: "warn", save: true });
  assert.deepEqual(view({ ready: true, changes: 4, ahead: 0 }), { text: "4 changes", tone: "warn", save: true });
  assert.deepEqual(view({ ready: true, changes: 0, ahead: 2 }), { text: "2 not pushed", tone: "warn", save: true });
  assert.deepEqual(view({ ready: false, changes: 0, ahead: 0 }), null);
});

import { parseFiles, saveResult, dialogHeight } from "../../.config/herdr-app/mods/omarchy-kdesk/state.js";

test("the dialog lists each changed file with its kind", () => {
  assert.deepEqual(parseFiles("modified  .config/nvim/init.lua\nnew       a b/c.js\ndeleted   x\n--\n1\n"), [
    { kind: "M", path: ".config/nvim/init.lua" }, { kind: "A", path: "a b/c.js" }, { kind: "D", path: "x" }]);
  assert.deepEqual(parseFiles("No changes since the last save.\n--\n2\n"), []);
});

test("a save that committed and pushed", () => {
  const r = saveResult({ code: 0, stdout: "== Files in this save\nSaved: feat: x\n", stderr: "To https://github.com/a/b.git\n   1..2  HEAD -> main\n" });
  assert.deepEqual(r, { ok: true, text: "Saved and pushed" });
});

test("only a push of earlier saves", () => {
  assert.deepEqual(saveResult({ code: 0, stdout: "Nothing to save.\n", stderr: "To https://github.com/a/b.git\n" }), { ok: true, text: "Pushed" });
  assert.deepEqual(saveResult({ code: 0, stdout: "Nothing to save.\n", stderr: "" }), { ok: true, text: "Nothing to save" });
});

test("a refused save shows kdesk's reason, not the whole output", () => {
  const r = saveResult({ code: 1, stdout: "== Files\n", stderr: "secret: .config/x.json:3 (token) [allow: ab12]\nerror: nothing was saved. Remove the secret, or add a false positive to manifest/secrets-allow.\n" });
  assert.equal(r.ok, false);
  assert.match(r.text, /secret: \.config\/x\.json:3/);
  assert.match(r.text, /nothing was saved/);
  assert.deepEqual(saveResult(null), { ok: false, text: "kdesk did not answer" });
});

test("the dialog grows with the files, up to eight rows", () => {
  assert.equal(dialogHeight(1) < dialogHeight(5), true);
  assert.equal(dialogHeight(8), dialogHeight(30));
});

import { suggestMessage } from "../../.config/herdr-app/mods/omarchy-kdesk/state.js";

const F = (kind, path) => ({ kind, path });

test("one area: its name as scope and the file names", () => {
  assert.equal(suggestMessage([F("M", ".config/herdr-app/mods/omarchy-kdesk/main.js"), F("M", ".config/herdr-app/mods/omarchy-kdesk/state.js")]),
    "chore(kdesk): update main.js, state.js");
  assert.equal(suggestMessage([F("M", ".config/nvim/lua/plugins/diff.lua")]), "chore(nvim): update diff.lua");
});

test("new files make it a feature, removed ones say so", () => {
  assert.equal(suggestMessage([F("A", ".config/herdr-app/mods/omarchy-notes/tags.js"), F("M", ".config/herdr-app/mods/omarchy-notes/main.js")]),
    "feat(notes): add tags.js, update main.js");
  assert.equal(suggestMessage([F("D", ".config/nvim/lua/plugins/minimap.lua")]), "chore(nvim): remove minimap.lua");
});

test("several areas are named, not every file", () => {
  assert.equal(suggestMessage([F("M", ".config/herdr-app/mods/omarchy-fx/main.js"), F("M", ".config/herdr-app/mods/omarchy-sysmon/main.js"),
    F("M", ".config/herdr-app/layouts/omarchy.json")]), "chore: update fx, sysmon, layout");
  assert.equal(suggestMessage([F("M", ".config/nvim/a.lua"), F("M", ".config/herdr-app/keys.json"), F("M", ".kdesk/lib/repo.sh"), F("M", ".config/herdr-app/themes/x.json")]),
    "chore: update nvim, keys, kdesk and 1 more");
});

test("docs, ci and tests get their own type", () => {
  assert.equal(suggestMessage([F("M", ".github/README.md"), F("M", ".github/header/src/Header.tsx")]), "docs: update README.md, Header.tsx");
  assert.equal(suggestMessage([F("M", ".github/workflows/ci.yml")]), "ci: update ci.yml");
  assert.equal(suggestMessage([F("A", ".kdesk/tests/test_x.sh"), F("M", ".kdesk/mod-tests/kdesk.test.mjs")]), "test: add test_x.sh, update kdesk.test.mjs");
});

test("many files in one area are counted", () => {
  const files = ["a", "b", "c", "d", "e"].map(n => F("M", `.config/nvim/lua/${n}.lua`));
  assert.equal(suggestMessage(files), "chore(nvim): update a.lua, b.lua, c.lua and 2 more");
});

test("nothing changed: no suggestion", () => {
  assert.equal(suggestMessage([]), "");
});

test("a copy of someone else's setup: its saves are local, nothing is pending", () => {
  const state = parseState("No changes since the last save.\n--\n3\nlocal\n");
  assert.deepEqual(state, { ready: true, changes: 0, ahead: 3, local: true });
  assert.deepEqual(view(state), { text: "saved locally", tone: "ok", save: false });
  assert.deepEqual(view({ ...state, changes: 2 }), { text: "2 changes", tone: "warn", save: true });
  assert.equal(parseState("--\n0\n").local, false);
});

test("a save kept on this computer is a success", () => {
  const r = saveResult({ code: 0, stdout: "Saved: x\nSaved on this computer. https://github.com/a/b.git only takes changes from its owner, so yours stay here.\n", stderr: "remote: Permission to a/b.git denied to c.\n" });
  assert.deepEqual(r, { ok: true, text: "Saved on this computer" });
});

test("the status script succeeds whether or not saves stay local", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, mkdirSync, writeFileSync, chmodSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { SCRIPT } = await import("../../.config/herdr-app/mods/omarchy-kdesk/state.js");
  const home = mkdtempSync(`${tmpdir()}/kdesk-chip-`);
  mkdirSync(`${home}/.kdesk/bin`, { recursive: true }); mkdirSync(`${home}/.kdesk.git`);
  writeFileSync(`${home}/.kdesk.git/HEAD`, "ref: refs/heads/main\n");
  writeFileSync(`${home}/.kdesk/bin/kdesk`, "#!/bin/sh\necho 'modified  a'\n"); chmodSync(`${home}/.kdesk/bin/kdesk`, 0o755);
  const run = () => execFileSync("sh", ["-c", SCRIPT], { encoding: "utf8", env: { ...process.env, HOME: home } });
  assert.equal(parseState(run()).local, false);   // exits 0 without the marker (it used to exit 1: no chip)
  writeFileSync(`${home}/.kdesk.git/kdesk-local-only`, "");
  assert.equal(parseState(run()).local, true);
});

test("saved locally only while saves are waiting; a sign-in problem says so", () => {
  assert.deepEqual(view({ ready: true, changes: 0, ahead: 0, local: true }), { text: "saved", tone: "ok", save: false });
  const r = saveResult({ code: 0, stdout: "Saved: x\nSaved on this computer, not pushed: https://github.com/a/b.git asked for a GitHub sign-in.\n", stderr: "" });
  assert.deepEqual(r, { ok: true, text: "Saved on this computer, not pushed: sign in to GitHub" });
});

import { parseUpdates, updateResult } from "../../.config/herdr-app/mods/omarchy-kdesk/state.js";

test("what another computer saved is listed, marking files also changed here", () => {
  const out = "new       a b/c.js\nmodified  .config/herdr-app/keys.json (changed here)\ndeleted   x\n";
  assert.deepEqual(parseUpdates(out), [{ kind: "A", path: "a b/c.js", here: false },
    { kind: "M", path: ".config/herdr-app/keys.json", here: true }, { kind: "D", path: "x", here: false }]);
  assert.deepEqual(parseUpdates("Already up to date.\n"), []);
});

test("an update comes before saving, so the two computers do not drift apart", () => {
  assert.deepEqual(view({ ready: true, changes: 2, ahead: 0 }, 3), { text: "3 updates", tone: "warn", update: true });
  assert.deepEqual(view({ ready: true, changes: 0, ahead: 0 }, 1), { text: "1 update", tone: "warn", update: true });
  assert.deepEqual(view({ ready: false, changes: 0, ahead: 0 }, 1), null);
});

test("the result of an update, in one line", () => {
  assert.deepEqual(updateResult({ code: 0, stdout: "Updated 2 files.\n", stderr: "" }), { ok: true, text: "Updated 2 files." });
  assert.equal(updateResult({ code: 1, stdout: "", stderr: "error: could not reach origin\n" }).text, "error: could not reach origin");
  assert.deepEqual(updateResult(null), { ok: false, text: "kdesk did not answer" });
});

import { checkedUpdates } from "../../.config/herdr-app/mods/omarchy-kdesk/state.js";

test("offline keeps the known updates; a refusal offers nothing", () => {
  assert.equal(checkedUpdates(null), null);
  assert.equal(checkedUpdates({ code: 1, stderr: "error: could not reach origin\n" }), null);
  assert.deepEqual(checkedUpdates({ code: 1, stderr: "error: this computer has saves that are not on origin" }), []);
  assert.deepEqual(checkedUpdates({ code: 0, stdout: "new       x\n" }), [{ kind: "A", path: "x", here: false }]);
});
