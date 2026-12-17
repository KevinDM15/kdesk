// Dragging a space to a new place (copied from omarchy-tabs/drag.js, with this list's 2px gap): the row follows the
// pointer, the rows it passes slide aside, and on release it glides into its slot. Sizes are heights here.
export const SLIDE = { duration: 160, easing: "ease-out" };
export const THRESHOLD = 4;           // pixels the pointer moves before a press becomes a drag
const GAP = 2;                        // between rows, as the list lays them out

// The left edge of each tab, from their widths.
export function starts(widths) {
  const out = [];
  let x = 0;
  for (const w of widths) { out.push(x); x += w + GAP; }
  return out;
}

// Where the dragged tab lands: the slot that holds its centre.
export function targetOf(widths, from, dx) {
  const s = starts(widths);
  const centre = s[from] + widths[from] / 2 + dx;
  for (let i = 0; i < widths.length; i++) if (centre < s[i] + widths[i] + GAP / 2) return i;
  return widths.length - 1;
}

// How far the dragged tab sits from its own slot once it is in `target`.
export function landing(widths, from, target) {
  const s = starts(widths);
  return target > from ? s[target] + widths[target] - widths[from] - s[from] : s[target] - s[from];
}

// How far each tab is drawn from its own slot: the dragged one by `dx`, the ones it passed by its width and a gap.
export function shifts(widths, from, dx, target) {
  const step = widths[from] + GAP;
  return widths.map((_, i) => i === from ? dx
    : target > from && i > from && i <= target ? -step
    : target < from && i >= target && i < from ? step : 0);
}

// What to draw: the tabs' order (the dragged one last, so it paints over the others) and each tab's `left`. Taking
// it out of its place moves the tabs after it back by its width, which their `left` gives back.
export function plan(widths, from, shift) {
  const order = [...widths.keys()].filter(i => i !== from).concat(from);
  const s = starts(widths);
  const last = widths.length - 1;
  const laidAt = s[last] + widths[last] - widths[from];   // where the strip puts the dragged tab, now last
  const left = widths.map((_, i) => i === from ? s[from] + shift[i] - laidAt : i > from ? shift[i] + widths[from] + GAP : shift[i]);
  return { order, left };
}
