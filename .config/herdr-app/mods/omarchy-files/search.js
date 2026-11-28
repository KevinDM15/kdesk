// Search for the Files panel: a box under the header; while it has text, a flat list of matching files replaces the
// tree. By name (several words must all appear in the path, case-insensitive) or, with the "Text" switch on, INSIDE
// the files (grep.js), listing the matching lines under each file. In a git repo it searches what git knows (tracked +
// untracked, not ignored); elsewhere a bounded `find`. It works on remote machines too (exec `on`).
// A new module in the folder, so a mod update does not overwrite it.
import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { exec } from "herdr";
import { fileAppearance } from "./appearance.js";
import { pick, menuFor, selBg, dragPaths } from "./selection.js";
import { hideDot, dotKey, foundRows } from "./view.js";
import { setShared } from "herdr";
import { previewing, previewBody } from "./preview.js";
import { GREP_SCRIPT, parseHits, MAX_FILES, MIN_CHARS } from "./grep.js";
import { openInNvim } from "./nvim.js";

const MAX = 200;
const SCRIPT = `cd "$1" || exit 2
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then git ls-files -co --exclude-standard
else find . -maxdepth 5 \\( -name .git -o -name node_modules -o -name .Trash -o -name Library \\) -prune -o -type f -print | sed 's#^\\./##'; fi |
awk -v q="$2" 'BEGIN { n = split(tolower(q), w, " ") } { l = tolower($0); for (i = 1; i <= n; i++) if (index(l, w[i]) == 0) next; print; if (++c > ${MAX}) exit }'`;

// True while this alternate body replaces the tree/Touched list: a search is typed, or a file is being previewed.
export const searching = self => Boolean(self.query) || previewing(self);

const searchKey = (self, query) => `${self.root}|${self.on}|${Boolean(self.byText)}|${query}`;
const tooShort = self => Boolean(self.byText) && self.query.trim().length < MIN_CHARS;

// Runs the search for the current query (a little after the last keystroke); stale answers are dropped.
// It never redraws on the spot, because the panel also calls it while rendering: event handlers do that themselves.
export function runSearch(self, cx) {
  const query = self.query.trim(), root = self.root, on = self.on, byText = Boolean(self.byText), seq = (self.searchSeq = (self.searchSeq ?? 0) + 1);
  self.searchFor = searchKey(self, query);                 // what is being searched, so the body does not start it twice
  if (!query || !root || tooShort(self)) { self.found = null; return; }
  cx.spawn(async cx => {
    await exec("sleep", [byText ? "0.35" : "0.2"]).catch(() => null);
    if (self.searchSeq !== seq) return;
    const r = await exec("sh", ["-c", byText ? GREP_SCRIPT : SCRIPT, "_", root, query], { on, timeout: byText ? 20000 : 15000 }).catch(() => null);
    if (self.searchSeq !== seq) return;
    const base = { root, on, query, byText };
    if (!r || r.code !== 0 || (byText && !r.stdout && r.stderr?.includes("fatal:"))) {
      self.found = { ...base, rows: [], error: r?.stderr?.trim().split("\n")[0] || "Search failed or took too long" };
    } else if (byText) self.found = { ...base, ...parseHits(r.stdout) };
    else {
      const lines = r.stdout.split("\n").filter(Boolean);
      self.found = { ...base, rows: lines.slice(0, MAX), limited: lines.length > MAX };
    }
    cx.notify();
  });
}

export const clearSearch = (self, cx) => {
  self.query = ""; self.found = null; self.searchSeq = (self.searchSeq ?? 0) + 1;
  self.searchIn?.set_value("");
  cx?.notify();
};

// The input's state: called from the panel's init() (a state cannot be created while rendering).
export function initSearch(self, cx) {
  self.kb = cx.focus_handle();                             // the panel's keyboard focus (keyboard.js)
  self.kbScroll = ScrollHandle.new();                      // lets the keyboard cursor scroll its row into view
  self.query = ""; self.searchFocused = false; self.byText = false;
  self.searchIn = InputState.new({ placeholder: "Search files…" });
  self.searchIn.on("change", (_e, cx) => { self.query = self.searchIn.value(); runSearch(self, cx); cx.notify(); });
  self.searchIn.on("focus", (_e, cx) => { self.searchFocused = true; cx.notify(); });
  self.searchIn.on("blur", (_e, cx) => { self.searchFocused = false; cx.notify(); });
}

// A square icon switch inside the search box. `on` paints it with the accent: the box is not in its default mode.
function boxButton(t, id, icon, tip, on, onClick) {
  return div().id(id).size(20).flex_none().flex().items_center().justify_center().rounded(0).cursor_pointer()
    .text_color(on ? t.accent : t.dim).when(on, el => el.bg(t.accent + "26"))
    .hover(s => s.bg(on ? t.accent + "40" : t.foreground + "14").text_color(on ? t.accent : t.foreground))
    .tooltip(tip).on_click(onClick)
    .child(svg(`mods/omarchy-files/icons/${icon}.svg`).size(13));
}

// The box under the header: one field with the input and, inside it, ✕ and the two switches.
export function searchBar(self, t) {
  if (previewing(self)) return div();                      // the preview has its own header
  const hidden = Boolean(hideDot());
  return h_flex().flex_none().px(10).py(6).border_b(1).border_color(t.border)
    .child(h_flex().flex_1().min_w(0).h(28).pr(3).gap(2).items_center().rounded(0).border_1()
      .border_color(self.searchFocused ? t.accent : t.input).bg(t.background)
      .child(div().flex_1().min_w(0)
        .child(Input.new(self.searchIn).w_full().h(26).px(8).items_center().text_size(12).text_color(t.foreground)))
      .when(Boolean(self.query), el => el.child(boxButton(t, "files-search-clear", "search-clear", "Clear the search", false,
        (_e, cx) => clearSearch(self, cx))))
      // Where the box looks: file names (default) or inside the files.
      .child(boxButton(t, "files-text-toggle", "search-inside",
        self.byText ? "Searching inside files · click to search names" : "Search inside files", Boolean(self.byText),
        (_e, cx) => { self.byText = !self.byText; self.found = null; runSearch(self, cx); cx.notify(); }))
      // Dotfiles: shown by default, lit while they are hidden. Remembered across restarts.
      .child(boxButton(t, "files-dot-toggle", hidden ? "search-eye-off" : "search-eye",
        hidden ? "Dotfiles hidden · click to show them" : "Hide dotfiles", hidden,
        () => setShared(dotKey, !hideDot()))));
}

function row(self, p, t) {
  const slash = p.lastIndexOf("/"), name = p.slice(slash + 1), dir = slash >= 0 ? p.slice(0, slash) : "";
  const abs = `${self.root}/${p}`, changed = Boolean(self.marks?.[abs]);
  return h_flex().id(`found-${p}`).h(30).flex_none().px(8).gap(7).items_center().rounded(0).cursor_pointer()
    .bg(selBg(self, abs, t)).hover(s => s.bg(t.foreground + "14"))
    .drag_paths(dragPaths(self, abs), { on: self.on })
    .on_click((e, cx) => pick(self, abs, e, cx, () => self.openAbs(abs, cx)))
    .on_mouse_down("right", () => menuFor(self, self.root, abs, false, changed))
    .child(image(`mods/omarchy-files/icons/${fileAppearance(name).icon}.svg`).size(16).flex_none())
    .child(div().flex_none().max_w(260).truncate().text_color(t.foreground).child(name))
    .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(dir));
}

// A content match: the file (click: open at its first match) with its matching lines (click: open at that line).
// One direct child per file, so the keyboard's row order stays the same as in name search.
function textRow(self, p, t) {
  const slash = p.lastIndexOf("/"), name = p.slice(slash + 1), dir = slash >= 0 ? p.slice(0, slash) : "";
  const abs = `${self.root}/${p}`, changed = Boolean(self.marks?.[abs]), h = self.found.hits[p];
  return v_flex().id(`found-${p}`).flex_none().pb(4)
    .on_mouse_down("right", () => menuFor(self, self.root, abs, false, changed))
    .child(h_flex().id(`hit-file-${p}`).h(28).flex_none().px(8).gap(7).items_center().rounded(0).cursor_pointer()
      .bg(selBg(self, abs, t)).hover(s => s.bg(t.foreground + "14"))
      .drag_paths(dragPaths(self, abs), { on: self.on })
      .on_click((e, cx) => pick(self, abs, e, cx, () => self.openAbs(abs, cx)))
      .child(image(`mods/omarchy-files/icons/${fileAppearance(name).icon}.svg`).size(16).flex_none())
      .child(div().flex_none().max_w(200).truncate().text_color(t.foreground).child(name))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(dir))
      .child(div().flex_none().text_size(11).text_color(t.accent).child(`${h.count}${h.count >= 50 ? "+" : ""}`)))
    .children(h.lines.map(m => h_flex().id(`hit-${p}:${m.line}`).h(22).flex_none().pl(31).pr(8).gap(8).items_center().cursor_pointer()
      .hover(s => s.bg(t.foreground + "14"))
      .on_click(() => openInNvim(abs, self.on, m.line))
      .child(div().flex_none().w(34).text_size(11).text_color(t.dim).child(String(m.line)))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(m.text.trim()))));
}

export function searchBody(self, t, cx) {
  if (previewing(self)) return previewBody(self, t);
  const f = self.found, note = text => div().p(10).text_size(12).text_color(t.dim).child(text);
  if (tooShort(self)) return v_flex().id("files-found").flex_1().min_h(0).child(note(`Type at least ${MIN_CHARS} characters`));
  // The folder, machine or mode changed under a standing query: search again.
  if (!f || f.root !== self.root || f.on !== self.on || f.byText !== Boolean(self.byText) || f.query !== self.query.trim()) {
    if (self.query.trim() && self.searchFor !== searchKey(self, self.query.trim())) runSearch(self, cx);
    return v_flex().id("files-found").flex_1().min_h(0).child(note("Searching…"));
  }
  const rows = foundRows(self);
  const none = `${f.byText ? "No file contains" : "No files match"} “${f.query}”${f.rows.length ? " (dotfiles hidden)" : ""}`;
  return v_flex().id("files-found").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(self.kbScroll).p(6)
    .when(Boolean(f.error), el => el.child(note(f.error)))
    .when(!f.error && !rows.length, el => el.child(note(none)))
    .children(rows.map(p => (f.byText ? textRow : row)(self, p, t)))
    .when(f.limited, el => el.child(note(`First ${f.byText ? `${MAX_FILES} files` : `${MAX} matches`}: type more to narrow it down`)));
}
