// "Touched": the files changed in the repo of the focused pane (modified, staged, new), newest first by file
// time, with +N -M line counts and how long ago. It reads git only (no agent logs), so it works with any agent
// or by hand. A new module in the folder, so a mod update does not overwrite it.
import { div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec } from "herdr";
import { fileAppearance, gitStatus, statusColor } from "./appearance.js";
import { pick, menuFor, selBg, selCount, clearSel, dragPaths } from "./selection.js";

const UNTRACKED_COUNTS = 40;
// Removed lines / deleted files in a fixed red: some themes (hackerman) are all green and have no red to tell +N from -M.
const RED = "#ff5c57";

// Sections are separated by an RS byte: top folder | git status | git diff --numstat | "mtime<TAB>path" lines.
const SCRIPT = `cd "$1" || exit 2
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 3
cd "$top" || exit 3
printf '%s' "$top"
printf '\\036'
git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames -uall
printf '\\036'
git --no-optional-locks diff --numstat -z --no-renames HEAD 2>/dev/null
printf '\\036'
names() { git diff --name-only -z --no-renames HEAD 2>/dev/null; git diff --name-only -z --no-renames --cached 2>/dev/null; git ls-files -o --exclude-standard -z; }
T=$(printf '\\t')
if stat -f %m . >/dev/null 2>&1; then names | xargs -0 stat -f "%m$T%N" 2>/dev/null; else names | xargs -0 stat -c "%Y$T%n" 2>/dev/null; fi
true`;

function parse(out) {
  const [head, st = "", ns = "", mt = ""] = out.split("\x1e");
  const mtimes = new Map();
  for (const line of mt.split("\n")) {
    const i = line.indexOf("\t");
    if (i > 0) mtimes.set(line.slice(i + 1), Number(line.slice(0, i)));
  }
  const stats = new Map();
  for (const entry of ns.split("\0").filter(Boolean)) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(entry);
    if (m) stats.set(m[3], { add: m[1] === "-" ? null : Number(m[1]), del: m[2] === "-" ? null : Number(m[2]) });
  }
  const rows = [];
  for (const entry of st.split("\0").filter(Boolean)) {
    const xy = entry.slice(0, 2), path = entry.slice(3);
    rows.push({ path, xy, mark: gitStatus(xy), untracked: xy === "??", add: null, del: null, ...stats.get(path), mtime: mtimes.get(path) ?? 0 });
  }
  rows.sort((a, b) => (b.mtime || 0) - (a.mtime || 0) || a.path.localeCompare(b.path));
  return { top: head.trim(), rows };
}

export async function loadTouched(cwd, on) {
  const r = await exec("sh", ["-c", SCRIPT, "_", cwd], { on, timeout: 20000 });
  if (r.code === 3) throw new Error("Not a git repository");
  if (r.code !== 0) throw new Error(r.stderr?.trim().split("\n")[0] || "Cannot read git status");
  const found = parse(r.stdout);
  // New files have no diff stats: count their lines (the newest ones only; the paths go as arguments, not a shell string).
  const fresh = found.rows.filter(row => row.untracked).slice(0, UNTRACKED_COUNTS);
  if (fresh.length) {
    const wc = await exec("wc", ["-l", ...fresh.map(row => row.path)], { cwd: found.top, on, timeout: 15000 }).catch(() => null);
    for (const line of (wc?.stdout ?? "").split("\n")) {
      const m = /^\s*(\d+) (.+)$/.exec(line);
      const row = m && m[2] !== "total" ? fresh.find(x => x.path === m[2]) : null;
      if (row) row.add = Number(m[1]);
    }
  }
  return found;
}

function ago(mtime) {
  if (!mtime) return "";
  const s = Math.max(0, Date.now() / 1000 - mtime);
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

const note = (t, text) => div().p(10).text_size(12).text_color(t.dim).child(text);

function row(self, r, t) {
  const slash = r.path.lastIndexOf("/"), name = r.path.slice(slash + 1), dir = slash >= 0 ? r.path.slice(0, slash) : "";
  const color = statusColor(r.mark, t);
  const abs = `${self.touched.top}/${r.path}`, gone = r.mark === "D";
  return h_flex().id(`touched-${r.path}`).h(30).flex_none().px(8).gap(7).items_center().rounded(0).cursor_pointer()
    .bg(selBg(self, abs, t)).hover(s => s.bg(t.foreground + "14"))
    .when(!gone, el => el.drag_paths(dragPaths(self, abs), { on: self.on }))
    .on_click((e, cx) => gone ? self.openAbs(abs, cx) : pick(self, abs, e, cx, () => self.openAbs(abs, cx)))
    .on_mouse_down("right", () => menuFor(self, self.touched.top, abs, false, true, gone))
    .child(image(`mods/omarchy-files/icons/${fileAppearance(name).icon}.svg`).size(16).flex_none())
    .child(div().flex_none().max_w(260).truncate().text_color(r.mark === "D" ? t.dim : color).child(name))
    .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(dir))
    .when(r.mark === "A", el => el.child(div().flex_none().text_size(10).text_color(t.ansi2).child("new")))
    .when(r.mark === "D", el => el.child(div().flex_none().text_size(10).text_color(RED).child("deleted")))
    .when(r.add != null && r.add > 0, el => el.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${r.add}`)))
    .when(r.del != null && r.del > 0, el => el.child(div().flex_none().text_size(11).text_color(RED).child(`−${r.del}`)))
    .child(div().flex_none().w(30).text_right().text_size(11).text_color(t.dim).child(ago(r.mtime)));
}

export function touchedBody(self, t) {
  const v = self.touched;
  if (!v) return v_flex().id("files-touched").flex_1().min_h(0).child(note(t, "Loading…"));
  if (v.error) return v_flex().id("files-touched").flex_1().min_h(0).child(note(t, v.error));
  return v_flex().id("files-touched").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(self.kbScroll).p(6)
    .when(!v.rows.length, el => el.child(note(t, "No changes: nothing touched in this repo")))
    .children(v.rows.map(r => row(self, r, t)));
}

// Tree | Touched (n): two small tabs in the panel header.
export function viewToggle(self, t) {
  const tab = (id, label) => div().id(`files-view-${id}`).px(8).py(3).text_size(11).cursor_pointer().rounded(0)
    .bg(self.view === id ? t.selected : t.foreground + "00").text_color(self.view === id ? t.foreground : t.muted)
    .hover(s => s.bg(t.foreground + "14"))
    .on_click((_e, cx) => self.setView(id, cx)).child(label);
  const n = self.touched?.rows?.length, picked = selCount(self);
  return h_flex().gap(2).items_center().child(tab("tree", "Tree")).child(tab("touched", n ? `Touched ${n}` : "Touched"))
    .when(picked > 0, el => el.child(div().id("files-sel-clear").ml(6).px(8).py(3).text_size(11).cursor_pointer().rounded(0)
      .text_color(t.accent).hover(s => s.bg(t.foreground + "14"))
      .on_click((_e, cx) => { clearSel(self); cx.notify(); }).child(`${picked} selected ✕`)));
}
