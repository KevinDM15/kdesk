// Commenting a diff in the Changes panel and sending the comments to an agent of the space.
import test from "node:test";
import assert from "node:assert/strict";
import { commentFor, put, drop, message, targets } from "../../.config/herdr-app/mods/omarchy-changes/comments.js";

const added = { kind: "+", number: 12, text: "const x = 1" };
const removed = { kind: "-", number: 12, text: "const x = 0" };

test("a comment sits on one side of a line: the old and the new line 12 are different", () => {
  const list = put(put([], commentFor("a.js", added, "use let")), commentFor("a.js", removed, "why removed?"));
  assert.equal(list.length, 2);
});

test("commenting the same line again replaces it, and an empty text removes it", () => {
  let list = put([], commentFor("a.js", added, "one"));
  list = put(list, commentFor("a.js", added, "  two  "));
  assert.deepEqual(list.map(c => c.text), ["two"]);
  assert.deepEqual(put(list, commentFor("a.js", added, "   ")), []);
  assert.deepEqual(drop(list, list[0].id), []);
});

test("hunk headers and notices can't be commented", () => {
  assert.equal(commentFor("a.js", { kind: "@", text: "@@ -1 +1 @@" }, "x"), null);
  assert.equal(commentFor("a.js", { kind: "", text: "No text diff available" }, "x"), null);
});

test("the message names file, line and code, in file and line order", () => {
  const list = [
    commentFor("b.js", { kind: " ", number: 3, text: "return y" }, "handle null"),
    commentFor("a.js", added, "use let\nand rename it"),
    commentFor("a.js", { kind: "-", number: 2, text: "  log(x)" }, "keep the log"),
  ];
  assert.equal(message(list), [
    "Review comments on the uncommitted changes:",
    "",
    "1. a.js:2 (removed line, number in the old file)",
    "   > log(x)",
    "   keep the log",
    "",
    "2. a.js:12",
    "   > const x = 1",
    "   use let",
    "   and rename it",
    "",
    "3. b.js:3",
    "   > return y",
    "   handle null",
  ].join("\n"));
});

test("only the space's agents, the focused one first, then the most recently active", () => {
  const agent = (address, space, seq, focused = false) => ({ address, space, seq, focused });
  const all = [agent("t1", "s1", 5), agent("t2", "s2", 9), agent("t3", "s1", 8), agent("t4", "s1", 1, true)];
  assert.deepEqual(targets(all, "s1").map(a => a.address), ["t4", "t3", "t1"]);
});
