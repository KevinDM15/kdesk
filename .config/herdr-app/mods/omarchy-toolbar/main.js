// A thin row of four buttons for the top of the sidebar: Settings, Keybindings, Mods and Add machine. It replaces
// the 2x2 block omarchy-chrome drew at the bottom (same actions, same icons, same update dots), in about 30px.
// Icons only: hover shows the name, and with a wide sidebar (300px or more) the names are written next to them.
// With the sidebar folded to its rail the four don't fit in a row: they stack, and the block grows to hold them.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, shared, updates, layout, settings } from "herdr";

const ROW = 34, COLUMN = 124;        // height of the layout block "sidebar-tools" in each shape
const NARROW = 120;                  // below this width the row of four does not fit

const find = (node, id) => {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) { const found = find(child, id); if (found) return found; }
  return null;
};

export default class Toolbar extends View {
  init() { this.width = 0; }

  // Gives the block the height its shape needs. Called from an event, never while rendering.
  fit() {
    const want = this.width < NARROW ? COLUMN : ROW, block = find(layout(), "sidebar-tools");
    if (block && block.size?.px !== want) run("layout.resize", { id: "sidebar-tools", px: want });
  }

  button(id, icon, label, action, { dot = false } = {}) {
    const t = theme(), named = this.width >= 300;
    const stacked = this.width > 0 && this.width < NARROW;
    return h_flex().id(id).when(!stacked, el => el.flex_1()).when(stacked, el => el.flex_none().w_full()).min_w(0).h(26).gap(6)
      .items_center().justify_center().relative().rounded(0)
      .border(1).border_color(t.foreground + "00").text_color(t.muted).cursor_pointer().tooltip(label)
      .hover(s => s.bg(t.foreground + "14").border_color(t.foreground + "40").text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => action())
      .child(svg(`mods/omarchy-chrome/${icon}.svg`).size(14).flex_none())
      .when(named, el => el.child(div().min_w(0).text_size(12).child(label.split(" ")[0])))
      .when(dot, el => el.child(div().size(6).rounded(0).bg(t.accent).absolute().top(2).right(4)));
  }

  render() {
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
      .child(this.button("tb-machine", "plus", "Add machine", () => run("mod.open", { name: "omarchy-machine-add" })));
  }
}
