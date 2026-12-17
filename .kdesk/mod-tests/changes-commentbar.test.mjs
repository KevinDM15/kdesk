// The comment flow of the Changes panel against a stand-in Herdr: click a line, write, send. Nothing real is sent.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const fake = (globalThis.fake = { store: {}, sent: [], reply: { code: 0, stdout: "", stderr: "" }, agents: [] });
const stubs = {
  // Every element method chains; what matters is kept: id, click handler, text and children.
  "gpui-kit": `
    export const element = () => {
      const node = { kids: [], click: null, key: null };
      const el = new Proxy(node, { get: (n, name) => {
        if (name in n) return n[name];
        if (name === "then") return undefined;
        return (...args) => {
          if (name === "id") n.key = args[0];
          if (name === "on_click") n.click = args[0];
          if (name === "child") n.kids.push(args[0]);
          if (name === "children") n.kids.push(...args[0]);
          if (name === "when" && args[0]) args[1](el);
          return el;
        };
      } });
      return el;
    };
    export const div = element;`,
  "gpui-base": `
    import { element } from "gpui-kit";
    export const v_flex = element, h_flex = element;
    export const InputState = { new: () => { let v = ""; const on = {}; return { on: (e, f) => (on[e] = f), value: () => v, set_value: (x) => (v = x), focus() {}, emit: (e, cx) => on[e](null, cx) }; } };
    export const Input = { new: element };`,
  herdr: `
    const f = globalThis.fake;
    export const agents = () => f.agents, spaces = () => [{ id: "s1", active: true }];
    export const shared = (k) => f.store[k], setShared = (k, v) => (f.store[k] = v), notify = () => {};
    export const hc = async (args) => { f.sent.push(args); return f.reply; };`,
};
registerHooks({
  resolve: (spec, ctx, next) => (spec in stubs ? { url: `stub:${spec}`, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith("stub:") ? { format: "module", source: stubs[url.slice(5)], shortCircuit: true } : next(url, ctx)),
});

const { element } = await import("gpui-kit");
const bar = await import("../../.config/herdr-app/mods/omarchy-changes/commentbar.js");

const theme = { accent: "#000000", foreground: "#ffffff", background: "#000000", border: "#111111", dim: "#222222", muted: "#333333", ansi1: "#ff0000" };
const tasks = [];
const cx = { notify() {}, spawn: (f) => tasks.push(f(cx)), stop_propagation() {} };
const find = (el, id) => (el?.key === id ? el : el?.kids?.map((k) => find(k, id)).find(Boolean));
const view = { root: "/repo", on: null, open: "a.js", handle: { focus() {} } };
bar.initComments(view);
const row = { kind: "+", number: 4, text: "let x" };
const comments = () => fake.store["omarchy-changes.comments"]?.["null:/repo"] ?? fake.store["omarchy-changes.comments"]?.[":/repo"] ?? [];

test("clicking a line and pressing Enter keeps the comment; the panel then offers to send it", () => {
  assert.equal(bar.commentBar(view, theme), null);
  // Rows of the virtual list must not carry a click listener (it blanks the diff); the list reports the click.
  assert.equal(bar.commentable(view, theme, row, element(), false).click, null);
  bar.rowClicked(view, row, cx);
  assert.equal(view.composing.line, 4);
  view.commentInput.set_value("use const");
  view.commentInput.emit("submit", cx);
  assert.deepEqual(comments().map((c) => [c.path, c.line, c.text]), [["a.js", 4, "use const"]]);
  assert.equal(view.composing, null);
});

test("with no agent in the space there is nothing to send to", () => {
  fake.agents = [{ address: "t9", space: "other", seq: 1, focused: false, tab_name: "elsewhere" }];
  assert.equal(find(bar.commentBar(view, theme), "comment-send"), undefined);
});

test("a refused send keeps the comments and says why", async () => {
  fake.agents = [{ address: "t1", space: "s1", seq: 1, focused: true, tab_name: "claude" }];
  fake.reply = { code: 1, stdout: "", stderr: "t1 is blocked" };
  find(bar.commentBar(view, theme), "comment-send").click(null, cx);
  await Promise.all(tasks);
  assert.match(view.note, /blocked/);
  assert.equal(comments().length, 1);
});

test("a sent comment goes to the space's agent and leaves the list", async () => {
  fake.sent.length = 0;
  fake.reply = { code: 0, stdout: "", stderr: "" };
  find(bar.commentBar(view, theme), "comment-send").click(null, cx);
  await Promise.all(tasks);
  assert.deepEqual(fake.sent.map((a) => a.slice(0, 2)), [["send", "t1"]]);
  assert.match(fake.sent[0][2], /a\.js:4\n {3}> let x\n {3}use const/);
  assert.deepEqual(comments(), []);
  assert.equal(bar.commentBar(view, theme), null);
});
