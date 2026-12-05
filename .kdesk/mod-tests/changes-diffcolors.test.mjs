// Changes panel: removed lines are red and added ones green, whatever the theme's ANSI colors are.
import test from "node:test";
import assert from "node:assert/strict";
import { diffColors, firstChangedLine } from "../../.config/herdr-app/mods/omarchy-changes/appearance.js";

const hue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const isRed = (hex) => { const h = hue(hex); return h >= 330 || h <= 25; };
const isGreen = (hex) => { const h = hue(hex); return h >= 80 && h <= 170; };

test("a theme whose ANSI red is green (Hackerman) still gets a red for removed lines", () => {
  const c = diffColors({ background: "#0B0C16", ansi1: "#50f872", ansi2: "#4fe88f" });
  assert.ok(isRed(c.removed), c.removed);
  assert.ok(isGreen(c.added), c.added);
});

test("a theme with a real red and green keeps its own colors", () => {
  assert.deepEqual(diffColors({ background: "#1e1e2e", ansi1: "#f38ba8", ansi2: "#a6e3a1" }), { removed: "#f38ba8", added: "#a6e3a1" });
});

test("a light theme without usable colors gets darker ones that read on white", () => {
  const dark = diffColors({ background: "#0B0C16", ansi1: "#7cf8f7", ansi2: "#7cf8f7" });
  const light = diffColors({ background: "#fafafa", ansi1: "#7cf8f7", ansi2: "#7cf8f7" });
  assert.notEqual(light.removed, dark.removed);
  assert.ok(isRed(light.removed) && isGreen(light.added));
});

test("grey or missing colors are not taken for red or green", () => {
  const c = diffColors({ background: "#000000", ansi1: "#888888" });
  assert.ok(isRed(c.removed) && isGreen(c.added));
});

test("the first changed line of a diff, in the new file", () => {
  const diff = (...l) => firstChangedLine(l);
  assert.equal(diff("@@ -10,3 +12,4 @@", " a", "+b", " c"), 13);
  // Only a deletion: the line where the removed text was.
  assert.equal(diff("@@ -5,3 +5,2 @@", " a", "-b", " c"), 6);
  assert.equal(diff("@@ -1,0 +1,1 @@", "+new"), 1);
  assert.equal(diff(), null);
});
