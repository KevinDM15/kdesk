// What the Files panel shows, as opposed to what exists: the "Dotfiles" switch (hide names starting with a dot) and
// dimming what .gitignore ignores. A new module in the folder, so a mod update does not overwrite it.
import { shared, exec } from "herdr";
import { statusColor } from "./appearance.js";

const KEY = "omarchy-files.hideDot";                      // remembered across restarts (shared state)
export const hideDot = () => shared(KEY) === true;
export const dotKey = KEY;
export const hiddenPath = p => p.split("/").some(s => s.startsWith("."));

// The entries of one folder as the tree shows them.
export function entriesOf(self, prefix) {
  const list = self.entries.get(prefix) ?? [];
  return hideDot() ? list.filter(e => !e.name.startsWith(".")) : list;
}

// Search results as shown (relative paths).
export function foundRows(self) {
  const rows = self.found?.rows ?? [];
  return hideDot() ? rows.filter(p => !hiddenPath(p)) : rows;
}

// A name's colour: git status colour, but dimmed when git ignores it (a changed file is never dimmed).
export const nameColor = (self, abs, mark, t) => (!mark && self.ignored?.has(abs) ? t.dim : statusColor(mark, t));

// Asks git which of the loaded entries are ignored (one call for all of them; no repository or no match: none).
export async function scanIgnored(self, cwd, on) {
  const rels = [];
  for (const [prefix, list] of self.entries) {
    for (const e of list) { if (rels.length < 4000) rels.push(prefix ? `${prefix}/${e.name}` : e.name); }
  }
  if (!rels.length) { self.ignored = new Set(); return; }
  const r = await exec("git", ["-C", cwd, "-c", "core.quotepath=off", "check-ignore", "--", ...rels], { on, timeout: 15000 }).catch(() => null);
  const root = self.root;
  self.ignored = new Set(r && r.code === 0 ? r.stdout.split("\n").filter(Boolean).map(p => `${root}/${p}`) : []);
}
