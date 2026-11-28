// Quick notes / clipboard shelf. Type a note and press Enter, or Paste to keep what is on the clipboard.
// Every note can carry a name ("what is this?") and be edited: Edit opens a name + content editor.
// Click a note to copy its content back to the clipboard; the x deletes it. Kept per Herdr space, plus a Global tab,
// in Herdr's shared state (shared.json), so it survives restarts. It is plain text on disk: no secrets.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { exec, shared, setShared, spaces, theme } from "herdr";

// Two scopes. "global" is the original list (omarchy-notes.items), so nothing written before is lost. "space" is a
// list per Herdr space, kept under the space's name (omarchy-notes.space.<name>): each space shows its own notes.
// `omarchy-notes.scope` remembers which tab was open. With no active space only Global exists.
const GLOBAL = "omarchy-notes.items", SCOPE = "omarchy-notes.scope", MAX = 60, LIMIT = 8000, NAME_LIMIT = 80;
// Keyed by the space's NAME, not its id: closing a space and opening another with the same name gets the notes back
// (ids are new each time). Renaming a space starts an empty list; two spaces with one name share theirs.
const spaceKey = sp => `omarchy-notes.space.${(sp.name || "").trim() || sp.id}`;
const activeSpace = () => spaces().find(s => s.active) ?? null;
const isGlobal = () => shared(SCOPE) === "global" || !activeSpace();
const keyNow = () => (isGlobal() ? GLOBAL : spaceKey(activeSpace()));
const list = key => { const v = shared(key); return Array.isArray(v) ? v : []; };
const read = () => list(keyNow());
const write = items => setShared(keyNow(), items.slice(0, MAX));

export default class Notes extends View {
  init(_props, cx) {
    this.copied = null; this.focused = false; this.editing = null;
    this.input = InputState.new({ placeholder: "Add a note…" });
    this.input.on("submit", (_e, cx) => { this.add(this.input.value()); this.input.set_value(""); cx.notify(); });
    this.input.on("focus", (_e, cx) => { this.focused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.focused = false; cx.notify(); });
    // One editor shared by whichever note is being edited.
    this.nameIn = InputState.new({ placeholder: "Name: what is this?" });
    this.nameIn.on("submit", (_e, cx) => this.save(cx));
    this.bodyIn = TextareaState.new({ placeholder: "Content", rows: 4 });
  }

  add(text) {
    text = String(text ?? "").replace(/\r\n/g, "\n").trim().slice(0, LIMIT);
    if (!text) return;
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const old = read().find(i => i.text === text);
    write([{ id, text, ...(old?.label ? { label: old.label } : {}) }, ...read().filter(i => i.text !== text)]);
  }

  remove(id) { if (this.editing === id) this.editing = null; write(read().filter(i => i.id !== id)); }

  setScope(scope, cx) { setShared(SCOPE, scope); this.editing = null; cx.notify(); }

  edit(item, cx) {
    this.editing = item.id;
    this.nameIn.set_value(item.label ?? "");
    this.bodyIn.set_value(item.text);
    cx.notify();
    cx.spawn(async () => { this.nameIn.focus(); });
  }

  save(cx) {
    const label = this.nameIn.value().trim().slice(0, NAME_LIMIT);
    const text = this.bodyIn.value().replace(/\r\n/g, "\n").trim().slice(0, LIMIT);
    if (!text || !this.editing) return;
    write(read().map(i => i.id === this.editing ? { id: i.id, text, ...(label ? { label } : {}) } : i));
    this.editing = null; cx.notify();
  }

  paste(cx) {
    this.add(cx.read_from_clipboard());
    cx.notify();
  }

  copy(item, cx) {
    cx.write_to_clipboard(item.text);
    this.copied = item.id; cx.notify();
    cx.spawn(async cx => {
      await exec("sleep", ["1.3"]).catch(() => null);
      if (this.copied === item.id) { this.copied = null; cx.notify(); }
    });
  }

  small(id, label, t, onClick, color) {
    return div().id(id).flex_none().px(6).py(1).text_size(11).text_color(color ?? t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).child(label);
  }

  editor(t) {
    const field = el => el.w_full().px(8).items_center().rounded(0).border_1().border_color(t.accent).bg(t.background).text_size(12).text_color(t.foreground);
    return v_flex().id("note-editor").w_full().gap(5).px(8).py(6).bg(t.raised).border_b(1).border_color(t.border)
      .child(field(Input.new(this.nameIn).h(26)))
      .child(field(Textarea.new(this.bodyIn).h(86).py(4)))
      .child(h_flex().gap(6).justify_end()
        .child(this.small("note-cancel", "Cancel", t, cx => { this.editing = null; cx.notify(); }))
        .child(this.small("note-save", "Save", t, cx => this.save(cx), t.ansi2)));
  }

  row(item, t) {
    if (this.editing === item.id) return this.editor(t);
    const lines = item.text.split("\n"), first = lines[0] || "…", done = this.copied === item.id;
    const title = item.label || first, extra = lines.length - 1;
    return h_flex().id(`note-${item.id}`).w_full().gap(6).px(8).py(4).items_center().cursor_pointer()
      .hover(s => s.bg(t.raised))
      .on_click((_e, cx) => this.copy(item, cx))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(12).font_semibold().text_color(done ? t.ansi2 : t.foreground).child(done ? "Copied ✓" : title))
        .when(Boolean(item.label), el => el.child(div().truncate().text_size(11).text_color(t.dim).child(first))))
      .when(extra > 0 && !done, el => el.child(div().flex_none().text_size(10).text_color(t.dim).child(`+${extra}`)))
      .child(this.small(`edit-${item.id}`, "Edit", t, cx => this.edit(item, cx), t.dim))
      .child(this.small(`del-${item.id}`, "×", t, cx => { this.remove(item.id); cx.notify(); }, t.dim));
  }

  render() {
    const t = theme(), items = read(), sp = activeSpace(), glob = isGlobal();
    if (this.editing && !items.some(i => i.id === this.editing)) this.editing = null;   // switched space / scope mid-edit
    const count = n => (n ? ` ${n}` : "");
    const tab = (id, label, on, disabled) => div().id(`notes-tab-${id}`).px(8).py(3).text_size(11).rounded(0)
      .bg(on ? t.selected : t.foreground + "00").text_color(on ? t.foreground : disabled ? t.dim : t.muted)
      .when(!disabled, el => el.cursor_pointer().hover(s => s.bg(t.foreground + "14")).on_click((_e, cx) => this.setScope(id, cx)))
      .child(label);
    return v_flex().size_full().bg(t.chrome).gap(4).py(6)
      .child(h_flex().flex_none().px(8).items_center().gap(6)
        .child(h_flex().gap(2).items_center()
          .child(tab("space", `${(sp?.name || "Space").slice(0, 18)}${count(sp ? list(spaceKey(sp)).length : 0)}`, !glob, !sp))
          .child(tab("global", `Global${count(list(GLOBAL).length)}`, glob, false)))
        .child(div().flex_1())
        .child(this.small("notes-paste", "Paste", t, cx => this.paste(cx))))
      .child(div().flex_none().px(8)
        .child(Input.new(this.input).w_full().h(26).px(8).items_center().rounded(0).border_1()
          .border_color(this.focused ? t.accent : t.input).bg(t.background).text_size(12).text_color(t.foreground)))
      .child(items.length
        ? v_flex().id("notes-list").flex_1().min_h(0).overflow_y_scrollbar().children(items.map(i => this.row(i, t)))
        : div().px(10).py(4).text_size(11).text_color(t.dim).child(glob ? "Global notes: type one, or Paste the clipboard" : `Notes for ${sp.name || "this space"}: type one, or Paste the clipboard`));
  }
}
