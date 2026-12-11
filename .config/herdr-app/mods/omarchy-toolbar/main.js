// A thin row of five buttons for the top of the sidebar: Settings, Keybindings, Mods, Add machine and Restore. It replaces
// the 2x2 block omarchy-chrome drew at the bottom (same actions, same icons, same update dots), in about 30px.
// Icons only: hover shows the name, and with a wide sidebar (300px or more) the names are written next to them.
// With the sidebar folded to its rail the five don't fit in a row: they stack, and the block grows to hold them.
// Restore runs tools/reapply.py: after a herdr-omarchy update copies its files over ours, it brings our changes back
// (a dot shows while an applied update hasn't been followed by a Restore).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, shared, setShared, updates, layout, settings, exec, appHome, notify, checking, agents } from "herdr";
import { voiceChanges } from "./voice.js";
import { restoreSummary, needsRestore } from "./restore.js";

const ROW = 34, COLUMN = 152;        // height of the layout block "sidebar-tools" in each shape
const NARROW = 140;                  // below this width the row of five does not fit
const RESTORED = "omarchy-toolbar.restored";   // the herdr-omarchy commit Restore last ran after

const find = (node, id) => {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) { const found = find(child, id); if (found) return found; }
  return null;
};

export default class Toolbar extends View {
  init() {
    this.width = 0; this.restoring = false;
    // First run: the update already applied is taken as restored (reapply.py was run by hand until now).
    if (!checking() && shared(RESTORED) == null) setShared(RESTORED, shared("omarchy-bar.update")?.sha ?? null);
  }

  restore(cx) {
    if (this.restoring || checking()) return;
    this.restoring = true; cx.notify();
    cx.spawn(async (cx) => {
      const applied = shared("omarchy-bar.update");
      try {
        const r = await exec("python3", [`${appHome()}/tools/reapply.py`], { timeout: 120000 });
        const s = restoreSummary(r.stdout, r.code, r.stderr);
        if (s.level !== "error") setShared(RESTORED, applied?.sha ?? null);
        notify({ title: s.title, body: s.body, level: s.level, timeout: s.level === "error" ? 15000 : 6000 });
      } catch (e) {
        notify({ title: "Restore failed", body: String(e?.message ?? e), level: "error" });
      } finally { this.restoring = false; cx.notify(); }
    });
  }

  // Gives the block the height its shape needs. Called from an event, never while rendering.
  fit() {
    const want = this.width < NARROW ? COLUMN : ROW, block = find(layout(), "sidebar-tools");
    if (block && block.size?.px !== want) run("layout.resize", { id: "sidebar-tools", px: want });
  }

  button(id, icon, label, action, { dot = false, busy = false } = {}) {
    const t = theme(), named = this.width >= 300;
    const stacked = this.width > 0 && this.width < NARROW;
    return h_flex().id(id).when(!stacked, el => el.flex_1()).when(stacked, el => el.flex_none().w_full()).min_w(0).h(26).gap(6)
      .items_center().justify_center().relative().rounded(6)
      .border(1).border_color(t.foreground + "00").text_color(t.muted).cursor_pointer().tooltip(label)
      .hover(s => s.bg(t.foreground + "14").border_color(t.foreground + "40").text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => action(cx))
      .child(busy ? svg("mods/omarchy-chrome/spinner.svg").size(14).flex_none().spin(900)
        : svg(icon.includes("/") ? icon : `mods/omarchy-chrome/${icon}.svg`).size(14).flex_none())
      .when(named, el => el.child(div().min_w(0).text_size(12).child(label.split(" ")[0])))
      .when(dot, el => el.child(div().size(6).rounded(6).bg(t.accent).absolute().top(2).right(4)));
  }

  // Speaks when an agent finishes or needs the person (after Herdr's chime), one phrase at a time.
  // Muted with the sounds (Settings > Alerts). render() runs whenever agents() changes.
  speak() {
    if (checking()) return;
    const { next, speak } = voiceChanges(this.voiceSeen ?? null, agents());
    this.voiceSeen = next;
    if (settings().sounds?.enabled === false) return;
    for (const text of speak)
      this.voice = (this.voice ?? Promise.resolve()).then(() =>
        exec("sh", ["-c", 'sleep 0.5; say -v Paulina -r 185 "$1"', "sh", text], { timeout: 20000 }).catch(() => null));
  }

  render() {
    this.speak();
    const t = theme();
    const stacked = this.width > 0 && this.width < NARROW;
    return (stacked ? v_flex() : h_flex()).id("toolbar").size_full().bg(t.chrome).px(6).gap(2).items_center()
      .when(stacked, el => el.justify_center())
      .on_size_change((size, cx) => {
        const width = size.width / (settings().zoom ?? 1);
        if (Math.abs(width - this.width) > 1) { this.width = width; cx.notify(); }
        this.fit();
      })
      .child(this.button("tb-settings", "settings", "Settings", () => run("mod.open", { name: "omarchy-settings" }), { dot: Boolean(updates().app.ready) }))
      .child(this.button("tb-keys", "keyboard", "Keybindings", () => run("mod.open", { name: "omarchy-keys" })))
      .child(this.button("tb-mods", "layers", "Mods", () => run("mod.open", { name: "omarchy-mod-manager" }), { dot: Boolean(shared("omarchy-bar.update-available")) }))
      .child(this.button("tb-machine", "plus", "Add machine", () => run("mod.open", { name: "omarchy-machine-add" })))
      .child(this.button("tb-restore", "mods/omarchy-toolbar/restore.svg", "Restore customizations", (cx) => this.restore(cx),
        { dot: needsRestore(shared("omarchy-bar.update"), shared(RESTORED)), busy: this.restoring }));
  }
}
