// Right-click menu of the Files panel, and the little dialog behind its actions. One mod, two modes
// (props().mode): "menu" is the popup under the pointer; "prompt" is the centred dialog that asks for a name
// (rename, new file, new folder, duplicate) or a confirmation (move to the Trash). The work is in ops.js.
// Works on this computer or on an ssh machine: the Files panel passes `on` (the machine, null for here) and every
// program the actions run goes there (remote.js). The clipboard-style actions copy to THIS computer's clipboard.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, openOverlay, run, setShared, shared, exec, notify, appHome, theme, checking, window } from "herdr";
import { baseName, dirName, copyName } from "./ops.js";
import { opsOn } from "./remote.js";
import { revealArgv } from "./reveal.js";
import { openInZed } from "./zed.js";

const opsFor = on => opsOn(exec, on ?? null);            // the file operations, run on that machine
// A fixed red: destructive actions must look dangerous in every theme (hackerman, for one, has no red at all).
const DANGER = "#ff5c57";
const ACTIONS = new Set(["rename", "newfile", "newfolder", "duplicate", "delete"]);
const LIST_MAX = 6;                                       // names listed in the "move N items" dialog
const CLIP = "omarchy-files.clip";                        // what was cut or copied: { mode, root, paths }

const relTo = (root, abs) => (abs.startsWith(root + "/") ? abs.slice(root.length + 1) : abs);

// Pastes what was cut or copied into `dest`. A cut is used once; a copy can be pasted again. Failures are named.
async function pasteInto(root, dest, on) {
  const clip = shared(CLIP);
  if (clip && (clip.on ?? null) !== (on ?? null)) {         // a cut/copy from another machine cannot be pasted here
    notify({ title: "Cannot paste here", body: "Cut, copy and paste work within one machine (this computer, or one ssh machine).", level: "error" });
    return;
  }
  const err = await opsFor(on).paste(root, clip, dest);
  if (err) notify({ title: "Could not paste everything", body: err.length > 200 ? `${err.slice(0, 197)}…` : err, level: "error" });
  else if (clip?.mode === "cut") setShared(CLIP, null);
  setShared("omarchy-files.tick", Date.now());
}

export default class FilesMenu extends View {
  init(_props, cx) {
    const p = props();
    if (checking() || !p?.overlay) return;
    this.error = null; this.busy = false;
    if (p.mode === "run") {                                // the keyboard's paste: no window, just do it and close
      // Also how the Changes panel opens a file in Zed (action "zed"), so the launcher lives in one place.
      cx.spawn(async () => { try { await (p.action === "zed" ? openInZed(p.root, p.abs, p.on, p.line ?? null) : pasteInto(p.root, p.dest, p.on)); } finally { closeOverlay(p.overlay); } });
      return;
    }
    if (p.mode === "prompt" && p.action !== "delete" && !p.paths) {
      const name = baseName(p.abs);
      this.input = InputState.new({ placeholder: p.action.startsWith("new") ? "name or folder/name" : "name",
        value: p.action === "rename" ? name : p.action === "duplicate" ? copyName(name) : "" });
      this.input.on("submit", (_e, cx) => this.submit(cx));
      this.input.on("change", (_e, cx) => { if (this.error) { this.error = null; cx.notify(); } });
      cx.spawn(async () => { this.input.focus(); });
    }
  }

  // ---- menu ----------------------------------------------------------------------------------------------
  choose(id, cx) {
    const p = props();
    if (id === "open") {
      setShared("launch.request", { name: "nvim", file: p.abs, on: p.on ?? null, at: Date.now() });
      run("mod.open", { name: "omarchy-launch-nvim" });
      return closeOverlay(p.overlay);
    }
    if (id === "zed") {
      // Closing the menu stops its script: close once Zed has the paths.
      cx.spawn(async () => { try { await openInZed(p.root, p.abs, p.on ?? null); } finally { closeOverlay(p.overlay); } });
      return;
    }
    if (id === "diff") {
      cx.spawn(async () => {
        try {
          const r = await exec("git", ["-C", p.isDir ? p.abs : dirName(p.abs), "rev-parse", "--show-toplevel"], { ...(p.on ? { on: p.on } : {}), timeout: 10000 }).catch(() => null);
          const top = r?.code === 0 ? r.stdout.trim() : "";
          if (top && p.abs.startsWith(top + "/")) {
            setShared("omarchy-changes.focus", { path: p.abs.slice(top.length + 1), at: Date.now() });
            run("layout.select", { stack: "panel-body", child: "changes" });
            run("layout.show", { id: "panel" });
          }
        } finally { closeOverlay(p.overlay); }
      });
      return;
    }
    if (id === "copypath" || id === "copyrel" || id === "copypaths") {
      const text = id === "copypath" ? p.abs : id === "copyrel" ? relTo(p.root, p.abs) : p.paths.map(x => relTo(p.root, x)).join("\n");
      cx.write_to_clipboard(text);
      notify({ title: "Copied", body: text.length > 90 ? `…${text.slice(-88)}` : text, timeout: 2500 });
      closeOverlay(p.overlay);
      return;
    }
    if (id === "preview") {                                // the Files panel reads this and shows the preview
      setShared("omarchy-files.preview", { abs: p.abs, at: Date.now() });
      return closeOverlay(p.overlay);
    }
    if (id === "stage" || id === "unstage") {
      cx.spawn(async () => {
        try {
          const ops = opsFor(p.on), err = await (id === "stage" ? ops.stage : ops.unstage)(p.root, p.git?.[id] ?? []);
          if (err) notify({ title: id === "stage" ? "Could not stage" : "Could not unstage", body: err.length > 200 ? `${err.slice(0, 197)}…` : err, level: "error" });
          setShared("omarchy-files.tick", Date.now());
        } finally { closeOverlay(p.overlay); }
      });
      return;
    }
    if (id === "discard") {                                // asks first: git cannot bring this back (a backup patch is kept)
      const paths = p.git?.discard ?? [];
      closeOverlay(p.overlay);
      const shown = Math.min(paths.length, LIST_MAX) + (paths.length > LIST_MAX ? 1 : 0);
      return openOverlay({ mod: "omarchy-files-menu", kind: "dialog", width: 440, height: 190 + shown * 18,
        props: { mode: "prompt", action: "discard", root: p.root, paths, gone: Boolean(p.gone), on: p.on ?? null } });
    }
    if (id === "cut" || id === "copy" || id === "cutmany" || id === "copymany") {
      const paths = p.paths ?? [p.abs], mode = id.startsWith("cut") ? "cut" : "copy";
      setShared(CLIP, { mode, root: p.root, paths, on: p.on ?? null });
      notify({ title: mode === "cut" ? "Cut" : "Copied", body: `${paths.length === 1 ? baseName(paths[0]) : `${paths.length} items`}: paste it in a folder`, timeout: 2500 });
      return closeOverlay(p.overlay);
    }
    if (id === "paste") {
      const dest = p.isDir ? p.abs : dirName(p.abs);
      cx.spawn(async () => { try { await pasteInto(p.root, dest, p.on); } finally { closeOverlay(p.overlay); } });
      return;
    }
    if (id === "reveal") {                                 // only for files on this computer
      if (p.on) return closeOverlay(p.overlay);
      cx.spawn(async () => {
        try {
          const [cmd, args] = revealArgv(window()?.platform, p.abs);
          const r = await exec(cmd, args, { timeout: 10000 }).catch(() => null);
          if (r?.code !== 0) notify({ title: "Could not open the folder", body: r?.stderr?.trim().split("\n")[0] ?? "", level: "error" });
        } finally { closeOverlay(p.overlay); }
      });
      return;
    }
    if (id === "clear") {                                  // the Files panel drops its selection when it sees the tick
      setShared("omarchy-files.tick", Date.now());
      return closeOverlay(p.overlay);
    }
    if (id === "trashmany") {
      closeOverlay(p.overlay);
      const shown = Math.min(p.paths.length, LIST_MAX) + (p.paths.length > LIST_MAX ? 1 : 0);
      return openOverlay({ mod: "omarchy-files-menu", kind: "dialog", width: 420, height: 156 + shown * 18,
        props: { mode: "prompt", action: "delete", root: p.root, paths: p.paths, on: p.on ?? null } });
    }
    if (!ACTIONS.has(id)) return;
    closeOverlay(p.overlay);
    openOverlay({ mod: "omarchy-files-menu", kind: "dialog", width: 420, height: id === "delete" ? 156 : 176,
      props: { mode: "prompt", action: id, root: p.root, abs: p.abs, isDir: p.isDir, on: p.on ?? null } });
  }

  // ---- prompt --------------------------------------------------------------------------------------------
  submit(cx) {
    const p = props();
    if (this.busy) return;
    const name = (this.input?.value() ?? "").trim();
    if (p.action !== "delete" && !name) { this.error = "Type a name"; cx.notify(); return; }
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async cx => {
      let err = null;
      const dir = p.paths ? p.root : p.isDir ? p.abs : dirName(p.abs);
      let backup = null;
      try {
        const ops = opsFor(p.on);
        // The backup patch lives on the machine the files are on: Herdr's own folder here, ~/.cache/herdr-discarded there.
        const backupDir = p.paths && p.action === "discard" ? (p.on ? `${await ops.home()}/.cache/herdr-discarded` : `${appHome()}/data/discarded`) : null;
        err = p.paths && p.action === "discard" ? await ops.discard(p.root, p.paths, backupDir, x => { backup = x; })
          : p.paths ? await ops.trashMany(p.root, p.paths)
          : p.action === "rename" ? await ops.rename(p.root, p.abs, name)
          : p.action === "newfile" ? await ops.create(p.root, dir, name, false)
          : p.action === "newfolder" ? await ops.create(p.root, dir, name, true)
          : p.action === "duplicate" ? await ops.duplicate(p.root, p.abs, name)
          : await ops.trash(p.root, p.abs);
      } catch (e) { err = String(e?.message ?? e); }
      this.busy = false;
      // Several items: some may have moved even when others failed, so the panel refreshes either way.
      if (err && p.paths) setShared("omarchy-files.tick", Date.now());
      if (err) { this.error = err.length > 200 ? `${err.slice(0, 197)}…` : err; cx.notify(); return; }
      setShared("omarchy-files.tick", Date.now());        // the Files panel reads it and refreshes
      if (backup) notify({ title: "Changes discarded", body: `Backup patch${p.on ? ` on ${p.on}` : ""} (git apply to undo): ${backup}`, timeout: 8000 });
      if (p.action === "newfile") {
        setShared("launch.request", { name: "nvim", file: `${dir}/${name}`, on: p.on ?? null, at: Date.now() });
        run("mod.open", { name: "omarchy-launch-nvim" });
      }
      closeOverlay(p.overlay);
    });
  }

  button(id, label, t, onClick, { danger = false, primary = false } = {}) {
    return div().id(id).px(14).py(6).text_size(12).cursor_pointer().rounded(6).border_1()
      .border_color(danger ? DANGER : primary ? t.accent : t.border)
      .bg(danger ? DANGER + "22" : primary ? t.accent + "22" : t.foreground + "00")
      .text_color(danger ? DANGER : t.foreground)
      .hover(s => s.bg(danger ? DANGER + "44" : t.foreground + "14"))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  // Confirmation for one or several items: their names (first LIST_MAX), nothing happens until the red button.
  // "delete": move to the Trash. "discard": throw away the work-tree changes of tracked files (a backup patch is kept).
  manyDialog(t, p) {
    const n = p.paths.length, names = p.paths.slice(0, LIST_MAX).map(x => baseName(x)), discard = p.action === "discard";
    const title = discard ? (p.gone ? `Restore ${n === 1 ? "this file" : `${n} files`}?` : `Discard changes in ${n === 1 ? "this file" : `${n} files`}?`) : `Move ${n} items to the Trash?`;
    const button = discard ? (p.gone ? "Restore" : "Discard") : `Move ${n} to Trash`;
    return v_flex().size_full().p(14).gap(10)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(title))
      .when(discard, el => el.child(div().text_size(11).text_color(t.dim)
        .child(p.gone ? "The file comes back from git." : "Git cannot bring these changes back. A backup patch is saved first (git apply to undo).")))
      .child(v_flex().gap(2)
        .children(names.map((x, i) => div().id(`fm-name-${i}`).truncate().text_size(12).text_color(t.muted).child(x)))
        .when(n > LIST_MAX, el => el.child(div().text_size(12).text_color(t.dim).child(`and ${n - LIST_MAX} more`))))
      .when(Boolean(this.error), el => el.child(div().text_size(12).text_color(DANGER).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(this.button("fm-cancel", "Cancel", t, () => closeOverlay(p.overlay)))
        .child(this.button("fm-ok", this.busy ? "Working…" : button, t, cx => this.submit(cx), { danger: true })));
  }

  render() {
    const t = theme(), p = props();
    if (!p?.overlay || p.mode === "run") return div();
    if (p.mode === "menu" || p.mode === "menu-many") {
      // p.items comes from the Files panel (menuitems.js): [label, id, tone?] or null for a divider.
      return v_flex().size_full().p(5).text_size(12.8).children((p.items ?? []).map((it, i) => it === null
        ? div().mx(7).my(4).h(1).bg(t.border)
        : div().id(`fm-${i}`).h(28).px(10).flex().items_center().rounded(6).cursor_pointer()
            .text_color(it[2] === "danger" ? DANGER : t.foreground)
            .hover(s => s.bg(t.foreground + "14"))
            .on_click((_e, cx) => this.choose(it[1], cx)).child(it[0])));
    }
    if (p.paths) return this.manyDialog(t, p);
    const name = baseName(p.abs), rel = p.abs.startsWith(p.root + "/") ? p.abs.slice(p.root.length + 1) : p.abs;
    const where = p.isDir ? rel : dirName(rel) === rel ? "" : dirName(rel);
    const title = p.action === "rename" ? `Rename “${name}”` : p.action === "duplicate" ? `Duplicate “${name}”`
      : p.action === "delete" ? `Move “${name}” to the Trash?` : p.action === "newfile" ? "New file" : "New folder";
    const hint = p.action === "delete" ? (p.isDir ? "The folder and everything in it. You can put it back from the Trash." : "You can put it back from the Trash.")
      : p.action.startsWith("new") ? `In ${where || "the project root"}. A name like src/new/file.ts also creates the folders.` : rel;
    return v_flex().size_full().p(14).gap(10)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(title))
      .child(div().text_size(11).text_color(t.dim).child(hint))
      .when(p.action !== "delete", el => el.child(Input.new(this.input).w_full().h(30).px(8).items_center().rounded(6).border_1()
        .border_color(this.error ? DANGER : t.accent).bg(t.background).text_size(13).text_color(t.foreground)))
      .when(Boolean(this.error), el => el.child(div().text_size(12).text_color(DANGER).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(this.button("fm-cancel", "Cancel", t, () => closeOverlay(p.overlay)))
        .child(p.action === "delete"
          ? this.button("fm-ok", this.busy ? "Moving…" : "Move to Trash", t, cx => this.submit(cx), { danger: true })
          : this.button("fm-ok", this.busy ? "Working…" : "OK", t, cx => this.submit(cx), { primary: true })));
  }
}
