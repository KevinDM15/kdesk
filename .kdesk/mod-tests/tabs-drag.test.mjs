// Dragging a tab: it follows the pointer, the tabs it passes slide aside by its width, and it lands in a slot.
import test from "node:test";
import assert from "node:assert/strict";
import { starts, targetOf, landing, shifts, plan } from "../../.config/herdr-app/mods/omarchy-tabs/drag.js";

const W = [100, 100, 140, 100];          // the third tab is the active, wider one

test("tabs sit one after another with a 4px gap", () => {
  assert.deepEqual(starts(W), [0, 104, 208, 352]);
});

test("the dragged tab lands in the slot that holds its centre", () => {
  assert.equal(targetOf(W, 0, 0), 0);
  assert.equal(targetOf(W, 0, 60), 1);
  assert.equal(targetOf(W, 0, 400), 3);
  assert.equal(targetOf(W, 3, -400), 0);
});

test("the tabs it passes move by its width and a gap, the others stay", () => {
  assert.deepEqual(shifts(W, 0, 230, 2), [230, -104, -104, 0]);
  assert.deepEqual(shifts(W, 3, -250, 1), [0, 104, 104, -250]);
});

test("on landing it sits where the tabs it passed were", () => {
  assert.equal(landing(W, 0, 2), 248);   // its right edge meets the third slot's right edge
  assert.equal(landing(W, 3, 1), -248);
});

test("drawn last, every tab still shows at its slot plus its shift", () => {
  const shift = shifts(W, 1, 150, 2);
  const { order, left } = plan(W, 1, shift);
  assert.deepEqual(order, [0, 2, 3, 1]);
  // Where the strip lays each tab out with that order, plus its left, is its slot plus its shift.
  const laid = []; let x = 0;
  for (const i of order) { laid[i] = x; x += W[i] + 4; }
  const s = starts(W);
  W.forEach((_, i) => assert.equal(laid[i] + left[i], s[i] + shift[i]));
});
