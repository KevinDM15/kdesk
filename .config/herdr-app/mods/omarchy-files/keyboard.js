// Keyboard for the Files panel, once a row has been clicked (that gives the panel the keyboard):
//   up / down (+shift to extend the selection), home / end, left / right (fold / unfold or step to the parent),
//   enter (open in nvim, or fold a folder), space (preview), F2 (rename), delete or cmd-backspace (Trash, with the usual
//   confirmation), cmd-c / cmd-x / cmd-v (copy, cut, paste), cmd-a (select all), escape (clear / close the preview).
// On Linux, Ctrl does what Cmd does. It does nothing while the search box has the keyboard. A new module in the folder, so a mod update does not
// overwrite it.
import { shared, setShared, notify, window } from "herdr";
import { asCmd } from "./oskeys.js";
import { visible, topLevel, clearSel } from "./selection.js";
import { openPrompt, openTrashMany, runPaste } from "./fileops.js";
import { openPreview, closePreview } from "./preview.js";

const CLIP = "omarchy-files.clip";
const baseName = p => p.slice(p.lastIndexOf("/") + 1);
const dirName = p => p.slice(0, p.lastIndexOf("/")) || "/";

// The folder the rows' paths and the actions are rooted in.
const rootOf = self => (self.query?.trim() ? self.root : self.view === "touched" ? self.touched?.top : self.root);

// The tree entry behind a path: { rel, dir, open }. Only in the tree view (the other lists hold files only).
function treeEntry(self, abs) {
  if (self.view !== "tree" || self.query?.trim() || !self.root || !abs.startsWith(self.root + "/")) return null;
  const rel = abs.slice(self.root.length + 1), i = rel.lastIndexOf("/");
  const e = self.entries.get(i < 0 ? "" : rel.slice(0, i))?.find(x => x.name === rel.slice(i + 1));
  return e ? { rel, dir: e.dir, open: self.folders.has(rel) } : null;
}

// Keeps the cursor row in view (rows are direct children of the scroll area, in the same order as `visible`).
function reveal(self, rows) {
  const i = rows.indexOf(self.cursor);
  if (i >= 0) self.kbScroll?.scroll_to_item(i);
}

function setCursor(self, rows, i, extend, cx) {
  const from = rows.indexOf(self.cursor), j = Math.max(0, Math.min(rows.length - 1, i));
  if (extend) {
    const a = rows.indexOf(self.anchor ?? self.cursor ?? rows[j]);
    self.anchor ??= self.cursor ?? rows[j];
    const lo = Math.min(a < 0 ? j : a, j), hi = Math.max(a < 0 ? j : a, j);
    (self.sel ??= new Set()).clear();
    for (const p of rows.slice(lo, hi + 1)) self.sel.add(p);
  } else if (from !== j) self.anchor = null;
  self.cursor = rows[j];
  reveal(self, rows);
  cx.notify();
}

// What a copy / cut / delete acts on: the selection when the cursor is part of it, else the cursor row.
const targets = self => (self.sel?.size > 1 && self.sel.has(self.cursor) ? topLevel([...self.sel]) : self.cursor ? [self.cursor] : []);

function clip(self, mode) {
  const paths = targets(self);
  if (!paths.length) return;
  setShared(CLIP, { mode, root: rootOf(self), paths, on: self.on ?? null });
  notify({ title: mode === "cut" ? "Cut" : "Copied", body: `${paths.length === 1 ? baseName(paths[0]) : `${paths.length} items`}: paste it in a folder`, timeout: 2500 });
}

export function onKey(self, e, cx) {
  if (self.searchFocused) return;
  const k = asCmd(e.keystroke, window()?.platform);        // Ctrl-C on Linux is Cmd-C here
  if (self.pv) {                                           // the preview has the panel: only escape / back
    if (k === "escape") { closePreview(self, cx); cx.stop_propagation(); }
    return;
  }
  const rows = visible(self);
  if (!rows.length) return;
  const i = rows.indexOf(self.cursor), root = rootOf(self), cur = self.cursor, entry = cur ? treeEntry(self, cur) : null;
  let handled = true;
  switch (k) {
    case "down": case "shift-down": setCursor(self, rows, i < 0 ? 0 : i + 1, k === "shift-down", cx); break;
    case "up": case "shift-up": setCursor(self, rows, i < 0 ? rows.length - 1 : i - 1, k === "shift-up", cx); break;
    case "home": setCursor(self, rows, 0, false, cx); break;
    case "end": setCursor(self, rows, rows.length - 1, false, cx); break;
    case "right":
      if (entry?.dir && !entry.open) self.toggle(entry.rel, cx);
      else if (entry?.dir) setCursor(self, rows, i + 1, false, cx);
      else handled = false;
      break;
    case "left":
      if (entry?.dir && entry.open) self.toggle(entry.rel, cx);
      else if (entry) { const parent = rows.indexOf(`${self.root}/${entry.rel.includes("/") ? entry.rel.slice(0, entry.rel.lastIndexOf("/")) : ""}`.replace(/\/$/, "")); if (parent >= 0) setCursor(self, rows, parent, false, cx); else handled = false; }
      else handled = false;
      break;
    case "enter":
      if (!cur) handled = false;
      else if (entry?.dir) self.toggle(entry.rel, cx);
      else self.openAbs(cur, cx);
      break;
    case "space":
      if (!cur) handled = false;
      else if (entry?.dir) self.toggle(entry.rel, cx);
      else { openPreview(self, cur, cx); cx.notify(); }
      break;
    case "f2": if (cur) openPrompt(root, cur, Boolean(entry?.dir), "rename", self.on ?? null); else handled = false; break;
    case "delete": case "cmd-backspace": {
      // A folder and what is inside it count as the folder alone, so ask about the item actually going to the Trash.
      const t = targets(self);
      if (t.length > 1) openTrashMany(root, t, self.on ?? null);
      else if (t.length) openPrompt(root, t[0], Boolean(treeEntry(self, t[0])?.dir), "delete", self.on ?? null);
      else handled = false;
      break;
    }
    case "cmd-c": if (cur) clip(self, "copy"); else handled = false; break;
    case "cmd-x": if (cur) clip(self, "cut"); else handled = false; break;
    case "cmd-v": {
      if (!shared(CLIP)?.paths?.length) { handled = false; break; }
      runPaste(root, entry?.dir ? cur : cur ? dirName(cur) : root, self.on ?? null);
      break;
    }
    case "cmd-a": { const s = (self.sel ??= new Set()); for (const p of rows) s.add(p); self.anchor = rows[0]; cx.notify(); break; }
    case "escape": if (self.sel?.size || self.cursor) { clearSel(self); self.cursor = null; cx.notify(); } else handled = false; break;
    default: handled = false;
  }
  if (handled) cx.stop_propagation();
}
