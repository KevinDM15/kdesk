#!/usr/bin/env python3
"""Re-applies the customizations that live inside files the omarchy "Mod Manager > Update" overwrites.

Run it after every update of the omarchy mods:   python3 ~/.config/herdr-app/tools/reapply.py

Each patch is idempotent (skips when its marker is already there) and refuses to guess: if the upstream text it
expects is gone, it prints "UPSTREAM CHANGED" and leaves that file alone. A copy `<file>.bak-pre-reapply` is saved
before the first change to a file. Whole mods that are ours (omarchy-prs, -ports, -docker, -notes, -spotify, -fx,
-sysmon, -toolbar, -launch-*) are never overwritten by an update, so they are not here.

Before those patches, the overlay: the bar's update copies EVERY file of herdr-omarchy's mods (and its layout) over
ours, so each upstream file we changed is remembered in tools/overlay/ (our copy, plus `.base`: the upstream file it
came from). After an update, our copy comes back; if upstream changed that file too, the two are merged like
`git merge-file`. A merge that conflicts leaves the file as the update wrote it, writes `<file>.reapply-conflict`
with the markers, and says UPSTREAM CHANGED: resolve by hand, then delete the .reapply-conflict file.
"""
import json, os, shutil, subprocess, sys, tempfile

APP = os.path.expanduser("~/.config/herdr-app")
MODS = os.path.join(APP, "mods")
CLONE = os.path.expanduser("~/.cache/herdr-omarchy")   # the bar's clone of herdr-omarchy (omarchy-bar/update.js)
OVERLAY = os.path.join(APP, "tools", "overlay")
LAYOUT = "layouts/omarchy.json"
PERSONAL = ("theme", "titlebar", "background")          # layout keys the update keeps from the person's file
results = []
conflicts = set()                                       # paths under APP waiting on a hand merge


def read(path):
    try:
        return open(path).read()
    except FileNotFoundError:
        return None


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w").write(text)


def applied_upstream():
    """{path: text} of herdr-omarchy's files at the commit the bar applied last, or None."""
    try:
        sha = json.load(open(os.path.join(APP, "shared.json")))["omarchy-bar.update"]["sha"]
        git = lambda *a: subprocess.run(["git", "-C", CLONE, *a], capture_output=True, check=True).stdout
        paths = [p for p in git("ls-tree", "-r", "--name-only", sha, "mods/").decode().split("\n") if p] + [LAYOUT]
    except (OSError, KeyError, TypeError, ValueError, subprocess.CalledProcessError):
        return None
    files = {}
    for p in paths:
        try:
            files[p] = git("show", f"{sha}:{p}").decode()
        except UnicodeDecodeError:
            pass                                           # pictures: never edited by us
    return files


def layout_norm(text, personal_from=None):
    """The layout as stable JSON text; `personal_from` lends its theme/titlebar/background."""
    try:
        data = json.loads(text)
        if personal_from is not None:
            mine = json.loads(personal_from)
            for k in PERSONAL:
                if k in mine:
                    data[k] = mine[k]
        return json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    except (ValueError, TypeError):
        return text


def merge3(live, base, ours):
    """(merged text, clean?) of upstream's change (base -> live) and ours (base -> ours)."""
    with tempfile.TemporaryDirectory() as d:
        files = []
        for name, text in (("upstream", live), ("base", base), ("ours", ours)):
            files.append(os.path.join(d, name)); write(files[-1], text)
        r = subprocess.run(["git", "merge-file", "-p", "-L", "upstream", "-L", "base", "-L", "ours", *files],
                           capture_output=True, text=True)
        return r.stdout, r.returncode == 0


def overlay(upstream, restore):
    """restore=True: bring our copies back over files an update replaced. Always: remember files we changed."""
    for rel, up in upstream.items():
        live_path, ours_path = os.path.join(APP, rel), os.path.join(OVERLAY, rel)
        live, ours, base = read(live_path), read(ours_path), read(ours_path + ".base")
        if live is None:
            continue
        if os.path.exists(live_path + ".reapply-conflict"):
            conflicts.add(live_path)
            results.append((f"overlay: {rel}", "UPSTREAM CHANGED: merge by hand, then delete its .reapply-conflict"))
            continue
        is_layout = rel == LAYOUT
        replaced = (layout_norm(live) == layout_norm(up, live)) if is_layout else live == up
        if not replaced:
            if live != ours or up != base:                 # our edits, newer than the copy we keep
                write(ours_path, live); write(ours_path + ".base", up)
            continue
        if not restore or ours is None or ours == live:
            continue
        if base == up:                                     # upstream didn't touch this file since our copy
            write(live_path, ours)
            results.append((f"overlay: {rel}", "RESTORED"))
            continue
        if is_layout:
            live, base, ours = layout_norm(live), layout_norm(base, live), layout_norm(ours)
        merged, clean = merge3(live, base, ours)
        if clean:
            write(live_path, merged); write(ours_path, merged); write(ours_path + ".base", up)
            results.append((f"overlay: {rel}", "MERGED with upstream's changes"))
        else:
            write(live_path + ".reapply-conflict", merged); conflicts.add(live_path)
            results.append((f"overlay: {rel}", f"UPSTREAM CHANGED: merge by hand, see {rel}.reapply-conflict"))


UPSTREAM = applied_upstream()
if UPSTREAM is None:
    results.append(("overlay", f"skipped: no applied herdr-omarchy commit in {CLONE}"))
else:
    overlay(UPSTREAM, restore=True)


def patch(rel, marker, steps, label):
    """steps: list of (old, new). Applied in order; every `old` must be found exactly once.
    marker: text whose presence means applied; a tuple when a later patch replaces this one's result."""
    path = os.path.join(MODS, rel)
    if not os.path.exists(path):
        results.append((label, "MISSING FILE " + rel)); return
    if path in conflicts:
        results.append((label, "waiting on the hand merge above")); return
    text = open(path).read()
    if any(m in text for m in ((marker,) if isinstance(marker, str) else marker)):
        results.append((label, "already applied")); return
    for old, new in steps:
        if text.count(old) != 1:
            results.append((label, f"UPSTREAM CHANGED (expected text found {text.count(old)}x): edit by hand")); return
        text = text.replace(old, new, 1)
    backup = path + ".bak-pre-reapply"
    if not os.path.exists(backup):
        shutil.copy2(path, backup)
    open(path, "w").write(text)
    results.append((label, "APPLIED"))


# 1) Tab bar: buttons for the panels that are ours (PRs, Ports, Docker, Notes). Icons live in omarchy-tabs/icons.
patch("omarchy-tabs/main.js", '"graph", "prs", "ports", "docker", "notes"', [
    ('''[...(shared("workspace.panels") ?? ["files", "changes"]), "graph"].filter(id => Boolean(find(body, id)))
        .filter(id => id !== "changes" || space?.branch != null)''',
     '''[...(shared("workspace.panels") ?? ["files", "changes"]), "graph", "prs", "ports", "docker", "notes"].filter(id => Boolean(find(body, id)))
        .filter(id => (id !== "changes" && id !== "prs") || space?.branch != null)'''),
    ('''      .when(enabled.includes("graph"), el => el.child(panelButton("graph", "Graph", "mods/omarchy-tabs/icons/graph.svg"))));''',
     '''      .when(enabled.includes("graph"), el => el.child(panelButton("graph", "Graph", "mods/omarchy-tabs/icons/graph.svg")))
      .when(enabled.includes("prs"), el => el.child(panelButton("prs", "PRs", "mods/omarchy-tabs/icons/prs.svg")))
      .when(enabled.includes("ports"), el => el.child(panelButton("ports", "Ports", "mods/omarchy-tabs/icons/ports.svg")))
      .when(enabled.includes("docker"), el => el.child(panelButton("docker", "Docker", "mods/omarchy-tabs/icons/docker.svg")))
      .when(enabled.includes("notes"), el => el.child(panelButton("notes", "Notes", "mods/omarchy-tabs/icons/notes.svg"))));'''),
], "tabs: PRs / Ports / Docker / Notes buttons")

# 2) Top bar globe: opens our Chrome launcher instead of the unmaintained herdr-browser.
patch("omarchy-bar/main.js", "omarchy-launch-browser", [
    ('''  run("tab.new", { name: "Browser", argv: ["sh", "-c", 'exec "${SHELL:-sh}" -lic "exec herdr-browser view"'] });''',
     '''  run("mod.open", { name: "omarchy-launch-browser" });'''),
], "bar: globe opens Chrome")

# 3a) Claude usage, which account a terminal runs: macOS has no /proc, so ps -E reads CLAUDE_CONFIG_DIR.
patch("omarchy-ai-usage/main.js", "ps -axEww", [
    ('''    const r = await exec("sh", ["-c", `found=; for f in $(grep -lzx "HC_TERMINAL_ID=$1" /proc/[0-9]*/environ 2>/dev/null); do found=1; grep -zs '^CLAUDE_CONFIG_DIR=' "$f" | tr '\\\\0' '\\\\n'; done; [ -n "$found" ]`, "_", terminal]).catch(() => null);''',
     '''    // macOS has no /proc: `ps -E` prints every process's environment, and awk keeps only the processes of this Herdr
    // terminal and prints nothing but their CLAUDE_CONFIG_DIR (the rest of the environment is never output).
    const script = `if [ -d /proc/self ]; then found=; for f in $(grep -lzx "HC_TERMINAL_ID=$1" /proc/[0-9]*/environ 2>/dev/null); do found=1; grep -zs '^CLAUDE_CONFIG_DIR=' "$f" | tr '\\\\0' '\\\\n'; done; [ -n "$found" ]; else ps -axEww -o pid=,command= 2>/dev/null | awk -v t="HC_TERMINAL_ID=$1" '{ f = 0; d = ""; for (i = 2; i <= NF; i++) { if ($i == t) f = 1; if (index($i, "CLAUDE_CONFIG_DIR=") == 1) d = substr($i, 19) } if (f) { found = 1; if (d != "") print "CLAUDE_CONFIG_DIR=" d } } END { exit (found ? 0 : 1) }'; fi`;
    const r = await exec("sh", ["-c", script, "_", terminal]).catch(() => null);'''),
], "ai-usage: account of each terminal on macOS")

# 3b) Claude usage, credentials: each account's login is a Keychain item (default, or sha256-suffixed).
patch("omarchy-ai-usage/providers.js", "Claude Code-credentials", [
    ('import { appHome, home, readTextFile } from "herdr";',
     'import { appHome, home, readTextFile, exec } from "herdr";'),
    ('''    const o = (await json(`${f.claude}/.credentials.json`))?.claudeAiOauth;
    if (!o?.accessToken) throw new Error(`no Claude Code login in ${f.claude.replace(home(), "~")}`);''',
     '''    let o = (await json(`${f.claude}/.credentials.json`))?.claudeAiOauth;
    // macOS keeps each profile's login in the Keychain, not in a file. The default profile (~/.claude) is stored as
    // "Claude Code-credentials"; a profile chosen with CLAUDE_CONFIG_DIR gets "Claude Code-credentials-<h>", where
    // <h> is the first 8 hex digits of the sha256 of that folder's path. Read in memory only, one item per account.
    if (!o?.accessToken) {
      const h = (await exec("sh", ["-c", 'printf %s "$1" | shasum -a 256 | cut -c1-8', "_", f.claude], { timeout: 10000 }).catch(() => null))?.stdout?.trim();
      const services = [
        ...(f.claude === `${home()}/.claude` ? ["Claude Code-credentials"] : []),
        ...(/^[0-9a-f]{8}$/.test(h ?? "") ? [`Claude Code-credentials-${h}`] : []),
      ];
      for (const service of services) {
        const kc = await exec("security", ["find-generic-password", "-s", service, "-w"], { timeout: 15000 }).catch(() => null);
        try { o = JSON.parse(kc?.stdout ?? "")?.claudeAiOauth; } catch { o = null; }
        if (o?.accessToken) break;
      }
    }
    if (!o?.accessToken) throw new Error(`no Claude Code login in ${f.claude.replace(home(), "~")}`);'''),
    ('''    const dirs = dir ? [dir] : claudeDirs.map(d => `${home()}/${d}`);''',
     '''    // Without a known profile, list ~/.claude plus any other profile folder that really exists.
    const all = claudeDirs.map(d => `${home()}/${d}`);
    const present = await Promise.all(all.map(async (d, i) => i === 0 || (await readTextFile(`${d}/.claude.json`).catch(() => null)) != null));
    const dirs = dir ? [dir] : all.filter((_, i) => present[i]);'''),
], "ai-usage: per-account credentials (Keychain)")

# 4) Files panel: Tree | Touched tabs (git-changed files, newest first) and files open in the nvim modal.
#    The heavy parts are touched.js and nvim.js (new files, not overwritten); this only wires them in.
patch("omarchy-files/main.js", 'from "./touched.js"', [
    ('import { fileAppearance, folderAppearance, gitStatus, statusColor } from "./appearance.js";',
     'import { fileAppearance, folderAppearance, gitStatus, statusColor } from "./appearance.js";\n'
     'import { loadTouched, touchedBody, viewToggle } from "./touched.js";\n'
     'import { openInNvim } from "./nvim.js";'),
    ('''    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.refresh(cx);''',
     '''    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.view = "tree"; this.touched = null;
    this.refresh(cx);'''),
    ('''        this.marks = marks; this.error = null; this.watch(cwd, cx);''',
     '''        this.marks = marks; this.error = null; this.watch(cwd, cx);
        if (this.view === "touched") this.touched = await loadTouched(cwd, on).catch(e => ({ error: String(e?.message ?? e), rows: [] }));'''),
    ('''  show(path, cx) {
    this.code?.release();''',
     '''  setView(view, cx) {
    this.view = view; this.show(null);
    if (view === "touched") {
      const { cwd, on } = location();
      this.touched = null; cx.notify();
      if (cwd) cx.spawn(async cx => {
        this.touched = await loadTouched(cwd, on).catch(e => ({ error: String(e?.message ?? e), rows: [] }));
        cx.notify();
      });
    } else cx.notify();
  }

  // Local files open in the nvim modal; on another machine the panel's own read-only preview is used.
  open(path, cx) { if (this.on || !this.root) return this.show(path, cx); openInNvim(`${this.root}/${path}`); }
  openAbs(abs, cx) {
    if (!this.on) return openInNvim(abs);
    if (this.root && abs.startsWith(this.root + "/")) this.show(abs.slice(this.root.length + 1), cx);
  }

  show(path, cx) {
    this.code?.release();'''),
    ('''.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.show(path, cx))''',
     '''.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.open(path, cx))'''),
    ('''        .child(div().text_size(11).text_color(t.muted).child("FILES"))''',
     '''        .child(this.file ? div().text_size(11).text_color(t.muted).child("FILES") : viewToggle(this, t))'''),
    ('''      .when(!this.file, el => el.child(v_flex().id("files-tree")''',
     '''      .when(!this.file && this.view === "touched", el => el.child(touchedBody(this, t)))
      .when(!this.file && this.view === "tree", el => el.child(v_flex().id("files-tree")'''),
], "files: Touched tab + files open in nvim modal")

# 5) Changes panel: syntax colours in the diff (the tokenizer is highlight.js, a new file that survives updates).
patch("omarchy-changes/main.js", 'from "./highlight.js"', [
    ('import { fileAppearance, gitStatus, statusColor } from "./appearance.js";',
     'import { fileAppearance, gitStatus, statusColor } from "./appearance.js";\nimport { tokenize, langFor } from "./highlight.js";'),
    ('''  setLines(lines) {
    this.rows = diffRows(lines);''',
     '''  setLines(lines) {
    this.lang = langFor(this.open);
    this.rows = diffRows(lines);'''),
    ('''  diffRow({ kind, number, text }, t, wrap) {''',
     '''  diffRow(row, t, wrap) {
    const { kind, number, text } = row;'''),
    ('''      .child(line(div().flex_1().min_w(0)).text_color(kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : t.foreground).child(text));
  }''',
     '''      .child(this.lang
        ? line(h_flex().flex_1().min_w(0).when(wrap, (e) => e.flex_wrap()).text_color(t.foreground))
            .children((row.tokens ??= tokenize(text, this.lang)).flatMap(([cls, s]) => (wrap ? s.match(/\\S+\\s*|\\s+/g) ?? [] : [s]).map((piece) => {
              const el = div().whitespace_nowrap().child(piece);
              const color = this.syntaxColor(cls, t);
              return color ? el.text_color(color) : el;
            })))
        : line(div().flex_1().min_w(0)).text_color(kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : t.foreground).child(text));
  }

  syntaxColor(cls, t) {
    return { kw: t.ansi5, str: t.ansi2, num: t.ansi3, com: t.dim, fn: t.ansi4, typ: t.ansi6, var: t.ansi1, op: t.muted }[cls];
  }'''),
], "changes: syntax colours in the diff")

# 6) Files panel: right-click menu on tree rows (rename, delete to Trash, new, duplicate, diff) + refresh after an action.
#    The menu is the omarchy-files-menu mod and fileops.js (new, not overwritten); these are the wiring lines.
patch("omarchy-files/main.js", 'from "./fileops.js"', [
    ('import { openInNvim } from "./nvim.js";',
     'import { openInNvim } from "./nvim.js";\nimport { openMenu } from "./fileops.js";'),
    ('import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window } from "herdr";',
     'import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window, shared } from "herdr";'),
    ('''  open(path, cx) { if (this.on || !this.root) return this.show(path, cx); openInNvim(`${this.root}/${path}`); }''',
     '''  open(path, cx) { if (this.on || !this.root) return this.show(path, cx); openInNvim(`${this.root}/${path}`); }
  // Right-click: local files only (a remote machine's files stay read-only here).
  menu(abs, isDir, changed) { if (!this.on && this.root) openMenu(this.root, abs, isDir, changed); }'''),
    ('''.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.open(path, cx))''',
     '''.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.open(path, cx))
        .on_mouse_down("right", () => this.menu(`${this.root}/${path}`, entry.dir, Boolean(mark)))'''),
    ('''    if (key() !== this.context) this.refresh(cx);
    const t = theme();
    return v_flex().id("files")''',
     '''    if (key() !== this.context) this.refresh(cx);
    // The menu mod bumps this after rename/delete/new/duplicate.
    if (shared("omarchy-files.tick") !== this.tick) { this.tick = shared("omarchy-files.tick"); this.refresh(cx); }
    const t = theme();
    return v_flex().id("files")'''),
], "files: right-click menu on the tree + refresh")

# 7) Changes panel: "View diff" from the Files menu selects that file here.
patch("omarchy-changes/main.js", "omarchy-changes.focus", [
    ('''    if (key() !== this.context) this.refresh(cx);
    const t = theme(), add = this.files.reduce(''',
     '''    if (key() !== this.context) this.refresh(cx);
    // Asked by the Files panel's menu: open this file's diff (once per request).
    const want = shared("omarchy-changes.focus");
    if (want?.path && want.at !== this.focusAt) { this.focusAt = want.at; if (this.open !== want.path) this.pick(want.path, cx); }
    const t = theme(), add = this.files.reduce('''),
], "changes: open a file's diff on request")

# 8) Files panel: select several rows (Cmd+click toggles, Shift+click ranges) and act on them from the right-click menu.
#    The logic is selection.js (new, not overwritten); this routes the row click, the menu and the refresh through it.
patch("omarchy-files/main.js", 'from "./selection.js"', [
    # keeps the fileops.js import: it is patch 6's marker, and removing it would make 6 re-apply (and duplicate) next time
    ('import { openMenu } from "./fileops.js";',
     'import { openMenu } from "./fileops.js";\nimport { pick, selBg, menuFor, clearSel } from "./selection.js";'),
    ('menu(abs, isDir, changed) { if (!this.on && this.root) openMenu(this.root, abs, isDir, changed); }',
     'menu(abs, isDir, changed) { if (!this.on && this.root) menuFor(this, this.root, abs, isDir, changed); }'),
    ('''.on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.open(path, cx))''',
     '''.bg(selBg(this, `${this.root}/${path}`, t))
        .on_click((e, cx) => pick(this, `${this.root}/${path}`, e, cx, () => entry.dir ? this.toggle(path, cx) : this.open(path, cx)))'''),
    ('{ this.tick = shared("omarchy-files.tick"); this.refresh(cx); }',
     '{ this.tick = shared("omarchy-files.tick"); clearSel(this); this.refresh(cx); }'),
    ('this.view = view; this.show(null);',
     'this.view = view; this.show(null); clearSel(this);'),
], "files: multi-select (Cmd/Shift click) + menu for the selection")

# 9) Files panel: drag a row (or the whole selection) onto a terminal to paste its path (drag_paths).
patch("omarchy-files/main.js", "dragPaths(", [
    ('import { pick, selBg, menuFor, clearSel } from "./selection.js";',
     'import { pick, selBg, menuFor, clearSel, dragPaths } from "./selection.js";'),
    ('''.bg(selBg(this, `${this.root}/${path}`, t))''',
     '''.bg(selBg(this, `${this.root}/${path}`, t))
        .drag_paths(dragPaths(this, `${this.root}/${path}`), { on: this.on })'''),
], "files: drag rows onto a terminal to paste paths")

# 10) Files panel: search box under the header; its results replace the tree/Touched list while it has text.
patch("omarchy-files/main.js", 'from "./search.js"', [
    ('import { pick, selBg, menuFor, clearSel, dragPaths } from "./selection.js";',
     'import { pick, selBg, menuFor, clearSel, dragPaths } from "./selection.js";\nimport { searchBar, searchBody, searching, runSearch, initSearch } from "./search.js";'),
    ('this.view = "tree"; this.touched = null;',
     'this.view = "tree"; this.touched = null; initSearch(this);'),
    ('{ this.tick = shared("omarchy-files.tick"); clearSel(this); this.refresh(cx); }',
     '{ this.tick = shared("omarchy-files.tick"); clearSel(this); if (this.query) runSearch(this, cx); this.refresh(cx); }'),
    ('''      .when(!this.file && this.view === "touched", el => el.child(touchedBody(this, t)))''',
     '''      .when(!this.file, el => el.child(searchBar(this, t)))
      .when(!this.file && searching(this), el => el.child(searchBody(this, t, cx)))
      .when(!this.file && !searching(this) && this.view === "touched", el => el.child(touchedBody(this, t)))'''),
    ('''.when(!this.file && this.view === "tree", el =>''',
     '''.when(!this.file && !searching(this) && this.view === "tree", el =>'''),
], "files: search box + results list")

# 11) Files panel: remember each changed file's git status letters (xys), which the menu uses to offer Stage / Unstage / Discard.
patch("omarchy-files/main.js", "xys[k] = xy", [
    ('        const marks = {};',
     '        const marks = {}, xys = {};'),
    ('            marks[`${top.stdout.trim()}/${entry.slice(3)}`] = gitStatus(xy);',
     '            const k = `${top.stdout.trim()}/${entry.slice(3)}`; marks[k] = gitStatus(xy); xys[k] = xy;'),
    ('this.marks = marks; this.error = null;',
     'this.marks = marks; this.xys = xys; this.error = null;'),
], "files: remember git status letters (stage/unstage/discard)")

# 12) Files panel: the Dotfiles switch (hide names starting with a dot) and dimming what .gitignore ignores.
patch("omarchy-files/main.js", 'from "./view.js"', [
    ('import { searchBar, searchBody, searching, runSearch, initSearch } from "./search.js";',
     'import { searchBar, searchBody, searching, runSearch, initSearch } from "./search.js";\nimport { entriesOf, nameColor, scanIgnored } from "./view.js";'),
    ('for (const entry of this.entries.get(prefix) ?? []) {',
     'for (const entry of entriesOf(this, prefix)) {'),
    ('.child(div().flex_1().min_w(0).truncate().text_color(statusColor(mark, t)).child(entry.name))',
     '.child(div().flex_1().min_w(0).truncate().text_color(nameColor(this, `${this.root}/${path}`, mark, t)).child(entry.name))'),
    ('this.marks = marks; this.xys = xys; this.error = null; this.watch(cwd, cx);',
     'this.marks = marks; this.xys = xys; this.error = null; this.watch(cwd, cx);\n        await scanIgnored(this, cwd, on).catch(() => {});'),
], "files: dotfiles switch + dim ignored files")

# 13) Files panel: preview a local file (image / Markdown / text) from the menu, in place of the list.
patch("omarchy-files/main.js", 'from "./preview.js"', [
    ('import { entriesOf, nameColor, scanIgnored } from "./view.js";',
     'import { entriesOf, nameColor, scanIgnored } from "./view.js";\nimport { consumePreview, closePreview } from "./preview.js";'),
    ('    const t = theme();\n    return v_flex().id("files")',
     '    consumePreview(this, cx);\n    const t = theme();\n    return v_flex().id("files")'),
    ('this.view = view; this.show(null); clearSel(this);',
     'this.view = view; this.show(null); clearSel(this); closePreview(this);'),
], "files: preview images / Markdown / text")

# 14) Files panel: keyboard (arrows, enter, space, F2, delete, cmd-c/x/v/a, escape) once a row was clicked.
#     init gets the focus handle, the root tracks it and routes key presses, the tree's scroll area can be scrolled to the cursor.
patch("omarchy-files/main.js", 'from "./keyboard.js"', [
    ('import { consumePreview, closePreview } from "./preview.js";',
     'import { consumePreview, closePreview } from "./preview.js";\nimport { onKey } from "./keyboard.js";'),
    ('initSearch(this);',
     'initSearch(this, cx);'),
    ('    return v_flex().id("files")',
     '    return v_flex().id("files").track_focus(this.kb).on_key_down((e, cx) => onKey(this, e, cx))'),
    ('v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().p(6)',
     'v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.kbScroll).p(6)'),
], "files: keyboard navigation + shortcuts")

# 15) Files panel on an ssh machine: the same menu, selection and keyboard as here (Reveal in Finder aside), and files
#     open in nvim on that machine instead of the read-only preview.
# marker: a comment of its own, NOT code that patch 16 rewrites (a vanished marker makes a patch re-apply and fail)
patch("omarchy-files/main.js", "on the ssh machine the space lives on (this.on)", [
    ('''  // Local files open in the nvim modal; on another machine the panel's own read-only preview is used.
  open(path, cx) { if (this.on || !this.root) return this.show(path, cx); openInNvim(`${this.root}/${path}`); }
  // Right-click: local files only (a remote machine's files stay read-only here).
  menu(abs, isDir, changed) { if (!this.on && this.root) menuFor(this, this.root, abs, isDir, changed); }
  openAbs(abs, cx) {
    if (!this.on) return openInNvim(abs);
    if (this.root && abs.startsWith(this.root + "/")) this.show(abs.slice(this.root.length + 1), cx);
  }''',
     '''  // Files open in the nvim modal, on this computer or on the ssh machine the space lives on (this.on).
  open(path, cx) { if (!this.root) return this.show(path, cx); openInNvim(`${this.root}/${path}`, this.on); }
  // Right-click: this computer or an ssh machine (the menu mod runs everything on `this.on`).
  menu(abs, isDir, changed) { if (this.root) menuFor(this, this.root, abs, isDir, changed); }
  openAbs(abs, cx) { openInNvim(abs, this.on); }'''),
], "files: ssh machines get the same menu, selection and nvim")

# 16) Files panel: a click on a picture opens it in the preview (here or on an ssh machine) instead of nvim.
patch("omarchy-files/main.js", "openFile(this", [
    ('import { consumePreview, closePreview } from "./preview.js";',
     'import { consumePreview, closePreview, openFile } from "./preview.js";'),
    ('openInNvim(`${this.root}/${path}`, this.on); }',
     'openFile(this, `${this.root}/${path}`, cx); }'),
    ('openAbs(abs, cx) { openInNvim(abs, this.on); }',
     'openAbs(abs, cx) { openFile(this, abs, cx); }'),
], "files: pictures open in the preview")

# 17) Changes panel: branch menu with a search box and the branches last used (branches.js, a new file; it replaces
#     the panel's toggleBranches/branchList on the instance, so only the import and the call are wired here).
patch("omarchy-changes/main.js", 'from "./branches.js"', [
    ('import { tokenize, langFor } from "./highlight.js";',
     'import { tokenize, langFor } from "./highlight.js";\nimport { initBranches } from "./branches.js";'),
    ('    this.branchInput = InputState.new({ placeholder: "New branch name" });\n',
     '    this.branchInput = InputState.new({ placeholder: "New branch name" });\n    initBranches(this, cx, READ);\n'),
], "changes: branch search + recent branches")

# 18) Files panel: folders show what changed inside them (the marks come from gitfolders.js, a new file). The menu
#     still gets the folder's own mark only, so a folder does not offer "View diff".
patch("omarchy-files/main.js", 'from "./gitfolders.js"', [
    ('import { onKey } from "./keyboard.js";',
     'import { onKey } from "./keyboard.js";\nimport { folderMarks } from "./gitfolders.js";'),
    ('this.marks = marks; this.xys = xys; this.error = null;',
     'this.marks = marks; this.dirMarks = folderMarks(marks); this.xys = xys; this.error = null;'),
    ('mark = this.marks[`${this.root}/${path}`];\n',
     'mark = this.marks[`${this.root}/${path}`];\n      const shown = mark ?? (entry.dir ? this.dirMarks?.[`${this.root}/${path}`] : undefined);\n'),
    ('.text_color(nameColor(this, `${this.root}/${path}`, mark, t)).child(entry.name))\n        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(statusColor(mark, t)).child(mark))));',
     '.text_color(nameColor(this, `${this.root}/${path}`, shown, t)).child(entry.name))\n        .when(Boolean(shown), el => el.child(div().text_size(11).text_color(statusColor(shown, t)).child(entry.dir ? "\u25cf" : shown))));'),
], "files: folders show changes inside them")

# 19) Tab bar: the GitHub account gh is using, left of the panel buttons, with a popup to switch it (ghbutton.js and
#     ghaccount.js are new files; the popup is the omarchy-gh-account mod). Only the import, init and the cell here.
patch("omarchy-tabs/main.js", 'from "./ghbutton.js"', [
    ('import { jump } from "./jump.js";',
     'import { jump } from "./jump.js";\nimport { initGh, ghButton } from "./ghbutton.js";'),
    ('    this.shells = {};\n',
     '    this.shells = {};\n    initGh(this, cx);\n'),
    ('      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/omarchy-tabs/icons/files.svg")))',
     '      .children([ghButton(this, t, stop, idle, hov)].filter(Boolean))\n      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/omarchy-tabs/icons/files.svg")))'),
], "tabs: GitHub account + switch")

# 20) Top bar: the left part takes exactly the width of its content (fitleft.js, a new file), so the fx and sysmon
#     chips sit right after the space name; its own fit() no longer resizes bar-left / ai-usage (that undid this).
patch("omarchy-bar/main.js", 'from "./fitleft.js"', [
    ('import { View, div, svg } from "gpui-kit";', 'import { View, div, svg } from "gpui-kit";\nimport { fitLeft } from "./fitleft.js";'),
    ("""      ? [["bar-left", { weight: 1 }], ["ai-usage", { weight: 2 }], ["bar-right", { px: buttons ? 90 : 0 }]]
      : [["bar-left", { weight: 3 }], ["ai-usage", { weight: 2.5 }], ["bar-right", { px: buttons ? 90 : 0 }]];""",
     """      ? [["bar-right", { px: buttons ? 90 : 0 }]]
      : [["bar-right", { px: buttons ? 90 : 0 }]];"""),
    ('    return row.pl(w?.platform === "macos" && !w.fullscreen ? 76 : 4)\n      .on_size_change((_size, cx) => {',
     '    return row.on_size_change((_size, cx) => {'),
    ('      })\n      .child(own(div().id("menu")',
     '      })\n      .child(h_flex().id("bar-left-content").h_full().flex_none().items_center().pl(w?.platform === "macos" && !w.fullscreen ? 76 : 4)\n        .on_size_change((size) => fitLeft(size.width))\n      .child(own(div().id("menu")'),
    ("child(`@${space.machine}`))));", "child(`@${space.machine}`)))));"),
], "bar: left part as wide as its content (status chips next to it)")

# 21) Pane headers: a pane named with pane.rename shows that name (a mod pane like HTTP showed its folder name).
patch("omarchy-pane/main.js", "p.name || own ||", [
    ('    const name = own || folder(p.cwd).split("/").pop() || p.program?.name || "shell";',
     '    const name = p.name || own || folder(p.cwd).split("/").pop() || p.program?.name || "shell";'),
], "pane: headers show the pane's own name")

# 22) Tab bar: an HTTP button after the panel buttons, to the space's HTTP tab (httpbutton.js, a new file).
patch("omarchy-tabs/main.js", ('from "./httpbutton.js"', 'from "./more.js"'), [
    ('import { jump } from "./jump.js";', 'import { jump } from "./jump.js";\nimport { httpButton } from "./httpbutton.js";'),
    ('      .when(enabled.includes("notes"), el => el.child(panelButton("notes", "Notes", "mods/omarchy-tabs/icons/notes.svg"))));',
     '      .when(enabled.includes("notes"), el => el.child(panelButton("notes", "Notes", "mods/omarchy-tabs/icons/notes.svg")))\n      .child(httpButton(t, stop, idle, hov, sel)));'),
], "tabs: HTTP button")

# 23) Tab bar: a DB button after HTTP, to the space's database tab (dbButton in httpbutton.js).
patch("omarchy-tabs/main.js", ("dbButton", 'from "./more.js"'), [
    ('import { httpButton } from "./httpbutton.js";', 'import { httpButton, dbButton } from "./httpbutton.js";'),
    ('      .child(httpButton(t, stop, idle, hov, sel)));', '      .child(httpButton(t, stop, idle, hov, sel))\n      .child(dbButton(t, stop, idle, hov, sel)));'),
], "tabs: DB button")

# 23b) Tab bar: only Files, Changes and Notes stay as buttons (with the GitHub account); Graph, PRs, Ports, Docker, HTTP
# and DB go in a "More" list (more.js, morebutton.js, and the omarchy-tabs-more popup: new files).
patch("omarchy-tabs/main.js", 'from "./more.js"', [
    ('import { httpButton, dbButton } from "./httpbutton.js";\n',
     'import { moreItems } from "./more.js";\nimport { moreButton } from "./morebutton.js";\n'),
    ('''      .when(enabled.includes("graph"), el => el.child(panelButton("graph", "Graph", "mods/omarchy-tabs/icons/graph.svg")))
      .when(enabled.includes("prs"), el => el.child(panelButton("prs", "PRs", "mods/omarchy-tabs/icons/prs.svg")))
      .when(enabled.includes("ports"), el => el.child(panelButton("ports", "Ports", "mods/omarchy-tabs/icons/ports.svg")))
      .when(enabled.includes("docker"), el => el.child(panelButton("docker", "Docker", "mods/omarchy-tabs/icons/docker.svg")))
      .when(enabled.includes("notes"), el => el.child(panelButton("notes", "Notes", "mods/omarchy-tabs/icons/notes.svg")))
      .child(httpButton(t, stop, idle, hov, sel))
      .child(dbButton(t, stop, idle, hov, sel)));''',
     '''      .when(enabled.includes("notes"), el => el.child(panelButton("notes", "Notes", "mods/omarchy-tabs/icons/notes.svg")))
      // Graph, PRs, Ports, Docker, HTTP and DB: in the "More" list (more.js), to keep the bar short.
      .children([moreButton(moreItems({ enabled, shownPanel: panel && !panel.hidden ? body?.active ?? null : null, space, panes: allPanes }),
        t, stop, idle, hov, sel)].filter(Boolean)));'''),
], "tabs: More list (Graph, PRs, Ports, Docker, HTTP, DB)")

# 24) Top bar: a long branch (or folder) is cut with … instead of pushing the status chips off the bar; the whole
#     name shows in a tooltip on hover.
patch("omarchy-bar/main.js", "max_w(BRANCH_MAX)", [
    ('''        .when(Boolean(here) && here !== space.name, (e) => e.child(div().flex_none().ml(8).text_color(t.muted).child(here)))
        .when(Boolean(space.branch), (e) => e.child(div().flex_none().ml(8).text_color(t.dim).child(space.branch)))''',
     '''        .when(Boolean(here) && here !== space.name, (e) => e.child(div().id("bar-here").flex_none().ml(8).max_w(BRANCH_MAX).truncate().tooltip(here).text_color(t.muted).child(here)))
        .when(Boolean(space.branch), (e) => e.child(div().id("bar-branch").flex_none().ml(8).max_w(BRANCH_MAX).truncate().tooltip(space.branch).text_color(t.dim).child(space.branch)))'''),
    ('import { fitLeft } from "./fitleft.js";', 'import { fitLeft } from "./fitleft.js";\nconst BRANCH_MAX = 220;   // px: a longer branch or folder is cut with …'),
], "bar: long branch cut")

# keys.json: Mod Manager installs (gitview) add "macos"/"linux"/"windows" sections that this Herdr rejects, and
# then NONE of the file's keys apply. This platform's keys move into their sections (a key already bound stays
# as it is) and the three sections go.
def fix_keys():
    path = os.path.join(APP, "keys.json")
    try:
        keys = json.load(open(path))
    except (OSError, ValueError):
        return
    platforms = [p for p in ("macos", "linux", "windows") if p in keys]
    if not platforms:
        return
    here = {"darwin": "macos", "win32": "windows"}.get(sys.platform, "linux")
    for section, bound in (keys.get(here) or {}).items():
        mine = keys.setdefault(section, {})
        for key, action in bound.items():
            mine.setdefault(key, action)
    for p in platforms:
        del keys[p]
    if not os.path.exists(path + ".bak-pre-reapply"):
        shutil.copy2(path, path + ".bak-pre-reapply")
    write(path, json.dumps(keys, indent=2, ensure_ascii=False) + "\n")
    results.append(("keys.json: per-platform sections", "APPLIED (this Herdr ignores the whole file with them)"))


fix_keys()

# Remember what the patches above just changed, so the next update gets it back too.
if UPSTREAM is not None:
    overlay(UPSTREAM, restore=False)

width = max(len(l) for l, _ in results)
for label, status in results:
    print(f"{label.ljust(width)}  {status}")
sys.exit(1 if any(s.startswith(("UPSTREAM", "MISSING")) for _, s in results) else 0)
