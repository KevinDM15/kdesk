// The toolbar speaks when an agent finishes or needs the person, naming its task and space.
import test from "node:test";
import assert from "node:assert/strict";
import { voiceChanges } from "../../.config/herdr-app/mods/omarchy-toolbar/voice.js";

const agent = (address, status, extra = {}) => ({
  address, status, title: "✳ Fix DB save", tab_name: "claude", space_name: "herdr",
  program: { name: "Claude Code" }, ...extra,
});

test("the first look only learns the current states", () => {
  const r = voiceChanges(null, [agent("a", "done"), agent("b", "blocked")]);
  assert.deepEqual(r.speak, []);
  assert.equal(r.next.get("a"), "done");
});

test("an agent that finishes is announced with its task and space", () => {
  const r = voiceChanges(new Map([["a", "working"]]), [agent("a", "done")]);
  assert.deepEqual(r.speak, ["Listo, señor. Terminé Fix DB save, en herdr. Revísalo cuando puedas."]);
});

test("an agent that needs the person asks for them", () => {
  const r = voiceChanges(new Map([["a", "working"]]), [agent("a", "blocked")]);
  assert.deepEqual(r.speak, ["Señor, te necesito en herdr: Fix DB save."]);
});

test("a state that did not change, or idle/working, says nothing", () => {
  const prev = new Map([["a", "done"], ["b", "idle"]]);
  const r = voiceChanges(prev, [agent("a", "done"), agent("b", "working"), agent("c", "idle")]);
  assert.deepEqual(r.speak, []);
});

test("a title that is only the program name falls back to the tab name", () => {
  const r = voiceChanges(new Map([["a", "working"]]), [agent("a", "done", { title: "Claude Code", tab_name: "api" })]);
  assert.deepEqual(r.speak, ["Listo, señor. Terminé api, en herdr. Revísalo cuando puedas."]);
});

test("a long task is cut to a short phrase", () => {
  const r = voiceChanges(new Map([["a", "working"]]), [agent("a", "blocked", { title: "⠂ " + "palabra ".repeat(20) })]);
  assert.ok(r.speak[0].length < 100);
});
