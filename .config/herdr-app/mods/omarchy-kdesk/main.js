// kdesk in Herdr. In the top bar (the layout's "kdesk" block): a chip that says whether the setup has changes kdesk
// has not saved, or saves not pushed; checked every 15 seconds with one shell call (a few milliseconds), and hidden
// on a machine without kdesk. A click opens this same mod as a dialog (props.dialog): the changed files, a message
// box, and Save & push, which runs `kdesk save --yes --push "<message>"` (kdesk's secret guard still applies).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, props, openOverlay, closeOverlay, playSound, shared, setShared, theme, checking, notify } from "herdr";
import { SCRIPT, SAVE, CHECK, UPDATE, checkedUpdates, updateResult, parseState, parseFiles, view, saveResult, dialogHeight, suggestMessage, ROWS } from "./state.js";

const EVERY = 15000;
const CHECK_EVERY = 10 * 60 * 1000;      // asks the remote, so far less often than the local look
const NOTIFIED = "omarchy-kdesk.notified"; // the updates already announced, so each set is announced once
const TICK = "omarchy-kdesk.tick";        // bumped after a save, so the chip looks again at once

export default class Kdesk extends View {
  init(_props, cx) {
    const p = props();
    this.dialog = Boolean(p?.dialog);
    if (this.dialog) return this.initDialog(p, cx);
    this.state = { ready: false, changes: 0, ahead: 0 };
    this.tick = shared(TICK);
    this.updates = [];
    this.refresh(cx);
    this.check(cx);
    cx.timer.every(EVERY, cx => this.refresh(cx));
    cx.timer.every(CHECK_EVERY, cx => this.check(cx));
  }

  check(cx) {
    cx.spawn(cx => this.look(cx));
  }

  async look(cx) {
    const r = await exec("sh", ["-c", CHECK], { timeout: 60000 }).catch(() => null);
    const next = checkedUpdates(r);
    if (!next) return;
    const key = JSON.stringify(next);
    if (next.length && shared(NOTIFIED) !== key) {
      setShared(NOTIFIED, key);
      notify({ title: "kdesk: update available", body: "Click Update in the top bar to get what your other computer saved." });
    }
    if (key !== JSON.stringify(this.updates)) { this.updates = next; cx.notify(); }
  }

  refresh(cx) {
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", SCRIPT], { timeout: 10000 }).catch(() => null);
      if (!r || r.code !== 0) return;
      const next = parseState(r.stdout);
      if (JSON.stringify(next) !== JSON.stringify(this.state)) { this.state = next; cx.notify(); }
    });
  }

  // Looks again first: the count can be up to EVERY old, and the dialog is sized for it (it can't grow later).
  open(cx) {
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", SCRIPT], { timeout: 10000 }).catch(() => null);
      if (r && r.code === 0) { this.state = parseState(r.stdout); cx.notify(); }
      if (this.updates.length) await this.look(cx);
      this.openDialog();
    });
  }

  openDialog() {
    const { changes, ahead, local } = this.state, update = this.updates;
    if (update.length) return openOverlay({ mod: "omarchy-kdesk", kind: "dialog", width: 560, height: dialogHeight(update.length), props: { dialog: true, update } });
    openOverlay({ mod: "omarchy-kdesk", kind: "dialog", width: 560, height: dialogHeight(changes), props: { dialog: true, changes, ahead, local: Boolean(local) } });
  }

  // The chip: a dot, what is pending, and Save when there is something to save or push.
  chip(t) {
    const v = view(this.state, this.updates.length);
    if (!v) return div();
    const color = v.tone === "ok" ? t.ansi2 : t.accent;
    return h_flex().size_full().items_center().justify_end().pr(4)
      .child(h_flex().id("kdesk-chip").h(22).px(9).gap(7).items_center().rounded(7).border_1().border_color(t.border)
        .bg(t.foreground + "08").text_size(12)
        .when(v.save || v.update, el => el.cursor_pointer().hover(s => s.bg(t.foreground + "14")).on_click((_e, cx) => this.open(cx)))
        .child(div().size(6).rounded(3).flex_none().bg(color))
        .child(div().flex_none().text_color(t.dim).child("kdesk"))
        .child(div().flex_none().text_color(v.save || v.update ? t.foreground : t.muted).child(v.text))
        .when(v.save || v.update, el => el.child(div().flex_none().px(7).rounded(4).font_semibold().text_size(11).bg(t.accent).text_color(t.background).child(v.update ? "Update" : "Save"))));
  }

  // ---- the dialog ----

  initDialog(p, cx) {
    if (checking() || !p?.overlay) return;
    this.files = null; this.busy = false; this.error = null;
    if (p.update) { this.files = p.update; return; }
    this.message = InputState.new({ placeholder: "What changed? Write it, or Generate message" });
    this.message.on("submit", (_e, cx) => this.save(cx));
    cx.spawn(async cx => {
      this.message.focus();
      const r = await exec("sh", ["-c", SCRIPT], { timeout: 10000 }).catch(() => null);
      this.files = parseFiles(r?.stdout);
      cx.notify();
    });
  }

  // While it runs, the form is replaced by a loader (nothing left to click); on success the dialog shows
  // "Guardado" in its middle with the done sound and closes itself; on a refusal the form comes back with why.
  save(cx) {
    if (this.busy) return;
    const p = props(), text = this.message.value().trim();
    this.message.blur();
    this.run(cx, ["-c", SAVE, "sh", text], saveResult, p);
  }

  apply(cx) {
    if (!this.busy) this.run(cx, ["-c", UPDATE], updateResult, props());
  }

  run(cx, args, read, p) {
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async cx => {
      const r = await exec("sh", args, { timeout: 120000 }).catch(e => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
      const result = read(r);
      this.busy = false;
      setShared(TICK, Date.now());
      if (!result.ok) { this.error = result.text; cx.notify(); return; }
      this.done = result.text;
      playSound("done");
      cx.notify();
      await cx.sleep(1600);
      closeOverlay(p.overlay);
    });
  }

  // The dialog's middle, while saving and once saved.
  centered(t, top, title, line) {
    return v_flex().size_full().items_center().justify_center().gap(12)
      .child(top)
      .child(div().text_size(16).font_semibold().text_color(t.foreground).child(title))
      .child(div().text_size(12).text_color(t.dim).child(line));
  }

  button(id, label, t, onClick, primary) {
    return div().id(id).px(14).py(6).rounded(7).text_size(12).cursor_pointer().border_1()
      .border_color(primary ? t.accent : t.border).bg(primary ? t.accent + "22" : t.foreground + "00")
      .text_color(t.foreground).hover(s => s.bg(t.foreground + "14"))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  renderDialog(t) {
    const p = props(), files = p.update ? this.files.map(f => f.here ? { ...f, path: `changed here · ${f.path}` } : f) : this.files;
    if (this.done) {
      return this.centered(t, div().size(52).flex().items_center().justify_center().border_2().border_color(t.ansi2)
        .text_size(26).text_color(t.ansi2).child("✓"), p.update ? "Updated" : "Guardado", this.done);
    }
    if (this.busy) {
      return this.centered(t, svg("mods/omarchy-tabs/icons/spinner.svg").size(34).text_color(t.accent).spin(900),
        p.update ? "Updating…" : p.local ? "Saving…" : "Saving and pushing…",
        p.update ? "Bringing what your other computer saved" : p.local ? "Checking for secrets, then saving on this computer" : "Checking for secrets, then sending it to your repository");
    }
    const color = { A: t.ansi2, M: t.ansi3, D: t.ansi1 };
    const what = p.changes ? `${p.changes} ${p.changes === 1 ? "file changed" : "files changed"}` : `${p.ahead} saved, not pushed yet`;
    const list = files === null ? [div().text_color(t.dim).child("Loading…")]
      : !files.length ? [div().text_color(t.dim).child("Nothing to save: Save & push sends the saves not pushed yet.")]
      : files.slice(0, ROWS).map(f => h_flex().h(22).gap(10).items_center()
        .child(div().w(12).flex_none().text_color(color[f.kind]).child(f.kind))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(f.path)));
    const more = files && files.length > ROWS ? files.length - ROWS : 0;
    const box = v_flex().id("kd-files").flex_shrink(1).min_h(0).overflow_y_scrollbar().px(10).py(6).rounded(8).border_1().border_color(t.border).bg(t.background).children(list)
        .when(more > 0, el => el.child(div().h(20).text_color(t.dim).child(`and ${more} more`)));
    if (p.update) return this.renderUpdate(t, p, box, what);
    return v_flex().size_full().p(16).gap(10).text_size(12)
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Save your setup"))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(what)))
      .child(box)
      .child(h_flex().gap(8).items_center()
        .child(Input.new(this.message).flex_1().min_w(0).h(32).px(8).items_center().rounded(7).border_1()
          .border_color(this.error ? t.ansi1 : t.accent).bg(t.background).text_size(13).text_color(t.foreground))
        // Writes a message from the changed files; it can still be edited or replaced.
        .when(Boolean(files?.length), el => el.child(div().id("kd-generate").h(32).px(10).flex().flex_none().items_center()
          .text_size(12).cursor_pointer().rounded(7).border_1().border_color(t.border).text_color(t.foreground)
          .hover(s => s.bg(t.foreground + "14"))
          .on_click((_e, cx) => { this.message.set_value(suggestMessage(files)); this.message.focus(); this.error = null; cx.notify(); })
          .child("Generate message"))))
      .child(div().text_size(11).text_color(this.error ? t.ansi1 : t.dim)
        .child(this.error ?? (p.local ? "Saved on this computer: this setup's repository takes changes from its owner only."
          : "kdesk checks for secrets before saving, then pushes to your repository.")))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(this.button("kd-cancel", "Cancel", t, () => closeOverlay(p.overlay)))
        .child(this.button("kd-save", p.local ? "Save" : "Save & push", t, cx => this.save(cx), true)));
  }

  renderUpdate(t, p, box, what) {
    return v_flex().size_full().p(16).gap(10).text_size(12)
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Update your setup"))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(`${p.update.length} from your other computer`)))
      .child(box)
      .child(div().text_size(11).text_color(this.error ? t.ansi1 : t.dim)
        .child(this.error ?? (p.update.some(f => f.here) ? "Files changed here are replaced; your copy is kept in ~/.kdesk-backup."
          : "Replaced files are backed up in ~/.kdesk-backup.")))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(this.button("kd-cancel", "Not now", t, () => closeOverlay(p.overlay)))
        .child(this.button("kd-update", "Update", t, cx => this.apply(cx), true)));
  }

  render(cx) {
    const t = theme();
    if (this.dialog) return this.files === undefined ? div() : this.renderDialog(t);
    if (shared(TICK) !== this.tick) { this.tick = shared(TICK); this.updates = []; this.refresh(cx); this.check(cx); }
    return this.chip(t);
  }
}
