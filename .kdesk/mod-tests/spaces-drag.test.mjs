// Dragging a space: the same geometry as the tabs, on row heights with the list's 2px gap.
import test from "node:test";
import assert from "node:assert/strict";
import { starts, targetOf, landing, shifts, plan } from "../../.config/herdr-app/mods/omarchy-spaces/drag.js";

const H = [26, 24, 26, 26];               // the second row is a worktree, a little shorter

test("rows sit one under another with a 2px gap", () => {
  assert.deepEqual(starts(H), [0, 28, 54, 82]);
});

test("dragged down past two rows it lands in the third slot, and they move up by its height", () => {
  assert.equal(targetOf(H, 0, 50), 2);
  assert.deepEqual(shifts(H, 0, 50, 2), [50, -28, -28, 0]);
  assert.equal(landing(H, 0, 2), 54);
});

test("drawn last, every row still shows at its slot plus its shift", () => {
  const shift = shifts(H, 1, -30, 0);
  const { order, left } = plan(H, 1, shift);
  const laid = []; let y = 0;
  for (const i of order) { laid[i] = y; y += H[i] + 2; }
  const s = starts(H);
  H.forEach((_, i) => assert.equal(laid[i] + left[i], s[i] + shift[i]));
});
