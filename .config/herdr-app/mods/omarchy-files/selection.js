// Multi-select for the Files panel (Tree and Touched): Cmd+click (Ctrl+click on Linux) toggles a row, Shift+click selects the range from the
// last one clicked, a plain click clears the selection and does what it always did. Right-click on a selected row opens
// the menu for the whole selection. A new module in the folder, so a mod update does not overwrite it.
import { openMenu, openMenuMany } from "./fileops.js";
import { entriesOf, foundRows } from "./view.js";
import { window } from "herdr";
import { primary } from "./oskeys.js";

const set = self => (self.sel ??= new Set());

export const clearSel = self => { self.sel?.clear(); self.anchor = null; };
export const selCount = self => self.sel?.size ?? 0;

// Rows on screen, top to bottom, as absolute paths: what a Shift range runs over (folders that are closed show no rows).
export function visible(self) {
  if (self.query?.trim() && self.found) return foundRows(self).map(p => `${self.root}/${p}`);
  if (self.view === "touched") {
    const v = self.touched;
    return (v?.rows ?? []).filter(r => r.mark !== "D").map(r => `${v.top}/${r.path}`);
  }
  const out = [];
  const walk = prefix => {
    for (const e of entriesOf(self, prefix)) {
      const p = prefix ? `${prefix}/${e.name}` : e.name;
      out.push(`${self.root}/${p}`);
      if (e.dir && self.folders.has(p)) walk(p);
    }
  };
  walk("");
  return out;
}

// Drop what sits inside another selected folder: moving the folder already covers it.
export function topLevel(paths) {
  const all = [...new Set(paths)];
  return all.filter(p => !all.some(q => q !== p && p.startsWith(q + "/")));
}

// The row's background: tinted while selected, a light wash on the keyboard cursor, clear otherwise.
export const selBg = (self, abs, t) => (self.sel?.has(abs) ? t.accent + (self.cursor === abs ? "48" : "30")
  : self.cursor === abs ? t.foreground + "1c" : t.foreground + "00");

// A click on a row. `normal` is what the click did before (open the file, fold the folder).
export function pick(self, abs, e, cx, normal) {
  const mods = e?.modifiers ?? {}, s = set(self);
  const main = primary(mods, window()?.platform);          // Cmd on macOS, Ctrl on Linux
  self.kb?.focus();                                        // a click gives the panel the keyboard (see keyboard.js)
  self.cursor = abs;
  if (!(main || mods.shift)) {
    if (s.size) { clearSel(self); cx.notify(); }
    return normal();
  }
  if (mods.shift && self.anchor) {
    const rows = visible(self), a = rows.indexOf(self.anchor), b = rows.indexOf(abs);
    if (a >= 0 && b >= 0) {
      if (!main) s.clear();                                // Shift alone replaces; Cmd+Shift adds
      for (const p of rows.slice(Math.min(a, b), Math.max(a, b) + 1)) s.add(p);
      cx.notify();
      return;
    }
  }
  if (s.has(abs)) s.delete(abs); else s.add(abs);          // Cmd+click (or Shift with no anchor yet)
  self.anchor = abs;
  cx.notify();
}

// What dragging this row to a terminal pastes: every selected item when the row is part of a selection, else itself.
export function dragPaths(self, abs) {
  const s = self.sel;
  return s && s.size > 1 && s.has(abs) ? topLevel([...s]) : [abs];
}

// `git status` letters of a file: from the tree's last scan (xys), else from the Touched list.
function xyOf(self, abs) {
  const x = self.xys?.[abs];
  if (x) return x;
  const v = self.touched;
  return v?.rows?.find(r => `${v.top}/${r.path}` === abs)?.xy;
}

// Which git actions apply to these files: stage (changed in the work tree or untracked), unstage (something staged),
// discard (tracked, changed in the work tree: untracked files are deleted with Delete, not discarded).
// Merge conflicts get none. Directories have no entry of their own, so they get none either.
export function gitSets(self, paths) {
  const sets = { stage: [], unstage: [], discard: [] };
  for (const abs of paths) {
    const xy = xyOf(self, abs);
    if (!xy || /U/.test(xy) || xy === "AA" || xy === "DD") continue;
    const untracked = xy === "??", staged = !untracked && xy[0] !== " ", unstaged = !untracked && xy[1] !== " ";
    if (untracked || unstaged) sets.stage.push(abs);
    if (staged) sets.unstage.push(abs);
    if (unstaged) sets.discard.push(abs);
  }
  return sets;
}

// Right-click. On a selected row with several selected: the menu of the whole selection. Otherwise the row's own menu.
// `gone`: the file is deleted on disk (Touched), so only the git actions and the path copies make sense.
export function menuFor(self, root, abs, isDir, changed, gone = false) {
  const s = set(self);
  if (s.size > 1 && s.has(abs)) {
    const paths = topLevel([...s]);
    return openMenuMany(root, paths, gitSets(self, paths), self.on ?? null);
  }
  openMenu(root, abs, isDir, changed, gitSets(self, [abs]), gone, self.on ?? null);
}
