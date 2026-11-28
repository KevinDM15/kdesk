// Top bar block: whether the setup has changes kdesk has not saved (or saves not pushed), with a Save button that
// opens a terminal tab running `kdesk save`. Checked every 15 seconds with one shell call (a few milliseconds);
// shows nothing on a machine without kdesk.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, run, spaces, focused, theme } from "herdr";
import { SCRIPT, SAVE_ARGV, parseState, view } from "./state.js";

const EVERY = 15000;

export default class Kdesk extends View {
  init(_props, cx) {
    this.state = { ready: false, changes: 0, ahead: 0 };
    this.refresh(cx);
    cx.timer.every(EVERY, cx => this.refresh(cx));
  }

  refresh(cx) {
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", SCRIPT], { timeout: 10000 }).catch(() => null);
      if (!r || r.code !== 0) return;
      const next = parseState(r.stdout);
      if (JSON.stringify(next) !== JSON.stringify(this.state)) { this.state = next; cx.notify(); }
    });
  }

  save() {
    const space = focused()?.space ?? spaces().find(s => s.active)?.id;
    run("tab.new", { name: "kdesk save", ...(space ? { space } : {}), argv: SAVE_ARGV });
  }

  render() {
    const t = theme(), v = view(this.state);
    if (!v) return div();
    const color = v.tone === "ok" ? t.ansi2 : t.accent;
    return h_flex().size_full().items_center().justify_start().gap(8).px(10).text_size(12)
      .child(div().flex_none().text_size(12).text_color(t.border).child("│"))
      .child(div().flex_none().text_size(11).text_color(t.dim).child("kdesk"))
      .child(div().flex_none().text_color(color).child(v.text))
      .when(v.save, el => el.child(div().id("kdesk-save").flex_none().px(6).text_size(11).cursor_pointer()
        .border_1().border_color(t.accent).text_color(t.accent).hover(s => s.bg(t.accent).text_color(t.background))
        .on_click(() => this.save()).child("Save")));
  }
}
