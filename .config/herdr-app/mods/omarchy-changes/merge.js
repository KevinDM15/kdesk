// The Changes panel's Merge dialog (props { role: "merge", ctx }) and its password dialog for Fetch, Pull
// and Push (props { role: "auth", ctx, op: {name, steps}, asked }). Merge fetches first, offers the
// remote's main branch, previews what comes in (commits, files, conflicts) and only then merges; a merge
// that stops on conflicts can be aborted here. When git asks for a password, a field shows up.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, theme, exec, writeTextFile, notify } from "herdr";
import { surface, button, dialogHeader, UI } from "./ui.js";
import { diffColors } from "./appearance.js";
import { runGit } from "./gitauth.js";
import { listRefs, pickTarget, preview, mergeState, startMerge, abortMerge } from "./mergeplan.js";
import { gitError } from "./graph/git.js";


export class MergeDialog {
  init(cx) {
    const p = props();
    this.ctx = p.ctx; this.op = p.op ?? null;
    this.refs = []; this.target = null; this.preview = null; this.error = null; this.fetchNote = null;
    this.handle = cx.focus_handle();
    this.user = InputState.new({ placeholder: "Username" });
    this.pass = InputState.new({ placeholder: "Password" });
    this.pass.set_masked(true);
    this.pass.on("submit", (_e, cx) => this.retry(cx));
    this.user.on("submit", (_e, cx) => this.pass.focus());
    this.filter = InputState.new({ placeholder: "Filter branches" });
    this.filter.on("change", (_e, cx) => cx.notify());
    this.filter.on("submit", (_e, cx) => { const first = this.shown()[0]; if (first) this.select(first, cx); });
    if (this.op) { this.ask(p.asked, cx); return; }
    this.phase = "loading";
    cx.spawn(async (cx) => {
      try {
        const state = await mergeState(exec, this.ctx);
        if (state.merging) { this.phase = "conflicts"; this.conflicts = state.conflicts; return; }
        await this.fetch(cx);
      } catch (e) { this.error = String(e?.message ?? e); this.phase = "ready"; }
      finally { cx.notify(); }
    });
    this.handle.focus();
  }

  // Shows git's question; the password field takes the keyboard.
  ask(asked, cx) {
    this.asked = asked; this.phase = "auth";
    if (asked?.kind === "username") this.user.focus(); else this.pass.focus();
    cx.notify();
  }

  // The network step, with whatever was typed: Fetch for Merge, or the panel's button.
  async network(cx) {
    const user = this.user.value().trim(), secret = this.pass.value();
    this.pass.set_value("");
    const steps = this.op ? this.op.steps : [["fetch", "--prune"]];
    for (const args of steps) {
      const r = await runGit(exec, writeTextFile, args, { cwd: this.ctx.root, on: this.ctx.on, user, secret: this.asked && secret ? secret : "" });
      if (r.asked) {
        this.error = this.asked && this.asked.kind !== "username" && secret ? "That didn't work. Check it and try again." : null;
        this.ask(r.asked, cx);
        return false;
      }
      if (r.code !== 0) throw new Error(gitError(r));
    }
    this.asked = null;
    return true;
  }

  async fetch(cx) {
    this.phase = "fetching"; cx.notify();
    try {
      if (!(await this.network(cx))) return;
    } catch (e) { this.fetchNote = `Couldn't fetch, so this uses the branches already here: ${e.message ?? e}`; }
    this.phase = "ready";
    const { refs, originHead } = await listRefs(exec, this.ctx);
    this.refs = refs;
    const target = pickTarget(refs, originHead, this.ctx.current);
    if (target) await this.load(target, cx);
    this.filter.focus();
  }

  retry(cx) {
    if (this.busy || this.phase !== "auth" || !this.canAnswer()) return;
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!this.op) await this.fetch(cx);
        else if (await this.network(cx)) { notify({ title: `${this.op.name} done`, level: "success", timeout: 3000 }); closeOverlay(props().overlay); }
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  // A typed answer only works on this computer, and never for a host-key question.
  canAnswer() { return Boolean(this.asked) && this.asked.kind !== "hostkey" && !this.ctx.on; }

  // Skips the fetch and merges from the branches already here.
  skipFetch(cx) {
    if (this.busy) return;
    this.asked = null; this.error = null; this.fetchNote = "Not fetched: this uses the branches already here.";
    cx.spawn(async (cx) => {
      try {
        const { refs, originHead } = await listRefs(exec, this.ctx);
        this.refs = refs; this.phase = "ready";
        const target = pickTarget(refs, originHead, this.ctx.current);
        if (target) await this.load(target, cx);
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { cx.notify(); }
    });
  }

  select(ref, cx) {
    if (this.busy || ref === this.target) return;
    cx.spawn(async (cx) => { await this.load(ref, cx); cx.notify(); });
  }

  async load(ref, cx) {
    this.target = ref; this.preview = null; this.error = null; this.previewing = true; cx.notify();
    try { const p = await preview(exec, this.ctx, ref); if (this.target === ref) this.preview = p; }
    catch (e) { if (this.target === ref) this.error = String(e?.message ?? e); }
    finally { if (this.target === ref) this.previewing = false; }
  }

  shown() {
    const q = this.filter.value().trim().toLowerCase();
    return this.refs.filter((r) => r !== this.ctx.current && (!q || r.toLowerCase().includes(q)));
  }

  merge(cx) {
    const p = this.preview;
    if (this.busy || !p || p.dirty || !p.count) return;
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await startMerge(exec, this.ctx, this.target);
        if (r.ok) { notify({ title: `Merged ${this.target} into ${this.ctx.current}`, level: "success", timeout: 3000 }); closeOverlay(props().overlay); return; }
        if (r.conflicts) { this.phase = "conflicts"; this.conflicts = r.conflicts; }
        else this.error = r.message;
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  abort(cx) {
    if (this.busy) return;
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      const r = await abortMerge(exec, this.ctx).catch((e) => ({ ok: false, message: String(e?.message ?? e) }));
      this.busy = false;
      if (r.ok) { notify({ title: "Merge aborted", level: "info", timeout: 3000 }); closeOverlay(props().overlay); }
      else { this.error = r.message; cx.notify(); }
    });
  }

  authView(t) {
    const a = this.asked, kind = a?.kind;
    const field = (id, state) => div().id(id).mt(8).h(UI.inputHeight).px(10).flex().items_center().border_1().border_color(t.input).bg(t.background)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(state).h_full().text_size(UI.text).text_color(t.foreground));
    const why = kind === "hostkey" ? "SSH doesn't know this server yet. Connect to it once from a terminal to accept its key, then try again."
      : this.ctx.on ? "This machine asks for a password. Set up an SSH key or a saved credential on it, then try again."
      : null;
    return v_flex().mt(12).p(10).border_1().border_color(t.accent).bg(t.chrome)
      .child(div().text_size(12).text_color(t.muted).child(kind === "passphrase" ? "Unlock your SSH key" : "Git asks you to sign in"))
      .child(div().pt(4).text_size(12.5).text_color(t.foreground).child(a?.prompt ?? ""))
      .when(Boolean(why), (el) => el.child(div().pt(8).text_size(12).text_color(t.ansi3).child(why)))
      .when(!why && kind === "username", (el) => el.child(field("auth-user", this.user)))
      .when(!why, (el) => el.child(field("auth-pass", this.pass)))
      .when(!why, (el) => el.child(div().pt(6).text_size(11).text_color(t.dim).child("Used for this run only. If git saves logins (credential helper), it keeps it there.")));
  }

  previewView(t) {
    const p = this.preview;
    if (this.previewing) return div().text_color(t.dim).child("Checking what would come in…");
    if (!p) return div().text_color(t.dim).child(this.target ? "" : "Pick a branch to see what it brings.");
    if (!p.count) return div().text_color(t.muted).child(`${this.ctx.current} already has everything in ${this.target}.`);
    const files = p.files.slice(0, 12), more = p.files.length - files.length;
    return v_flex().gap(2)
      .child(div().pb(4).font_semibold().child(`${p.count} commit${p.count === 1 ? "" : "s"} come in`))
      .children(p.commits.slice(0, 8).map((c) => h_flex().gap(8).text_size(12).child(div().flex_none().text_color(t.dim).child(c.hash)).child(div().min_w(0).truncate().child(c.subject))))
      .when(p.count > 8, (el) => el.child(div().text_size(12).text_color(t.dim).child(`and ${p.count - 8} more`)))
      .child(div().pt(10).pb(4).font_semibold().child(`${p.files.length} file${p.files.length === 1 ? "" : "s"} change`))
      .children(files.map((f) => h_flex().gap(8).text_size(12).child(div().w(12).flex_none().text_color({ A: diffColors(t).added, D: diffColors(t).removed, M: t.ansi3 }[f.status] ?? t.muted).child(f.status)).child(div().min_w(0).truncate().child(f.path))))
      .when(more > 0, (el) => el.child(div().text_size(12).text_color(t.dim).child(`and ${more} more`)))
      .child(div().pt(10).text_size(12.5).text_color(p.conflicts === null ? t.muted : p.conflicts.length ? t.ansi1 : t.ansi2)
        .child(p.conflicts === null ? "Couldn't check for conflicts." : p.conflicts.length ? `Conflicts in ${p.conflicts.length} file${p.conflicts.length === 1 ? "" : "s"}: ${p.conflicts.slice(0, 6).join(", ")}${p.conflicts.length > 6 ? "…" : ""}` : "No conflicts."));
  }

  render() {
    const t = theme(), close = () => closeOverlay(props().overlay), p = this.preview;
    const title = this.op ? `${this.op.name}: sign in` : this.phase === "conflicts" ? "Merge stopped" : `Merge into ${this.ctx.current}`;
    const canMerge = this.phase === "ready" && p && !p.dirty && p.count > 0 && !this.busy && !this.previewing;
    const conflicted = Boolean(p?.conflicts?.length);
    const footer = h_flex().flex_none().pt(14).gap(8).justify_end();
    let body, actions;
    if (this.phase === "conflicts") {
      body = v_flex().flex_1().min_h(0).pt(10).gap(4)
        .child(div().text_color(t.muted).child("These files conflict. Resolve them (they're in Changes), then commit, or abort to put the branch back as it was."))
        .children((this.conflicts ?? []).slice(0, 14).map((f) => div().text_size(12).text_color(t.ansi1).truncate().child(f)));
      actions = footer.child(button(t, "merge-resolve", "Resolve them", close)).child(button(t, "merge-abort", this.busy ? "Aborting…" : "Abort merge", (_e, cx) => this.abort(cx), "danger"));
    } else if (this.op) {
      body = v_flex().flex_1().min_h(0).child(this.authView(t));
      actions = footer.child(button(t, "auth-cancel", "Cancel", close)).when(this.canAnswer(), (el) => el.child(button(t, "auth-run", this.busy ? "Working…" : this.op.name, (_e, cx) => this.retry(cx), "primary")));
    } else {
      const shown = this.shown();
      body = v_flex().flex_1().min_h(0)
        .child(div().pt(8).text_size(12).text_color(this.fetchNote ? t.ansi3 : t.dim)
          .child(this.phase === "loading" ? "Checking the repository…" : this.phase === "fetching" ? "Fetching the latest from the remote…" : this.fetchNote ?? "Fetched the latest from the remote."))
        .when(this.phase === "auth", (el) => el.child(this.authView(t)))
        .when(this.phase === "ready", (el) => el
          .child(div().pt(12).pb(6).text_size(12).text_color(t.muted).child("Branch to merge"))
          .child(div().id("merge-filter").h(UI.inputHeight).px(10).flex().items_center().border_1().border_color(t.input).bg(t.background)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.filter).h_full().text_size(UI.text).text_color(t.foreground)))
          .child(v_flex().id("merge-refs").flex_none().h(132).mt(4).overflow_y_scroll().border_1().border_color(t.border)
            .when(!shown.length, (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child("No other branches")))
            .children(shown.map((r) => h_flex().id(`merge-ref-${r}`).h(26).flex_none().px(10).gap(8).items_center().text_size(12).cursor_pointer()
              .when(r === this.target, (e) => e.bg(t.selected).text_color(t.accent)).hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => this.select(r, cx))
              .child(svg("mods/omarchy-changes/branch.svg").size(12).flex_none().text_color(t.muted)).child(div().min_w(0).truncate().child(r)))))
          .child(v_flex().id("merge-preview").flex_1().min_h(0).mt(12).overflow_y_scroll().child(this.previewView(t)))
          .when(Boolean(p?.dirty), (el) => el.child(div().pt(8).text_size(12).text_color(t.ansi3).child("You have uncommitted changes. Commit or stash them first."))));
      actions = footer.child(button(t, "merge-cancel", "Cancel", close))
        .when(this.phase === "auth", (el) => el.child(button(t, "merge-skip", "Skip fetch", (_e, cx) => this.skipFetch(cx))))
        .when(this.phase === "auth" && this.canAnswer(), (el) => el.child(button(t, "merge-fetch", this.busy ? "Fetching…" : "Fetch", (_e, cx) => this.retry(cx), "primary")))
        .when(this.phase === "ready", (el) => el.child(button(t, "merge-run", this.busy ? "Merging…" : conflicted ? "Merge anyway" : "Merge", (_e, cx) => this.merge(cx), conflicted ? "danger" : "primary")
          .when(!canMerge, (b) => b.opacity(0.45))));
    }
    return surface(t, v_flex()).id("merge-dialog").track_focus(this.handle).size_full().min_h(0).p(UI.padding).text_size(12.8)
      .on_key_down((e, cx) => { if (e.key === "escape") { close(); cx.stop_propagation(); } })
      .child(dialogHeader(t, title, close))
      .child(body)
      .when(Boolean(this.error), (el) => el.child(div().pt(10).text_size(12).text_color(t.ansi1).child(this.error)))
      .child(actions);
  }
}
