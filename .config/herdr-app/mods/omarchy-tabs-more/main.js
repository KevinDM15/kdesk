// Popup of the tab bar's "More" button (omarchy-tabs/morebutton.js): the side panels and tabs that are not pinned to
// the bar, the open one marked. Picking one runs its commands, as more.js built them (open it, go to it, or close the open panel).
// Drawn as its own rounded card (frame "none"): a section per kind, each row an icon on a tile of its own color, the
// name and what it is for. Sizes match morebutton.js (46 px rows, 26 px headings).
// props: { overlay, items: [{ id, label, hint, tint, icon, kind, on, commands: [[name, args]] }] } (built by omarchy-tabs/more.js)
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, checking } from "herdr";

const SECTIONS = [{ kind: "panel", title: "Side panels" }, { kind: "tab", title: "Tabs" }];

export default class TabsMore extends View {
  pick(item) {
    closeOverlay(props().overlay);
    for (const [name, args] of item.commands) run(name, args);
  }

  row(i, t) {
    const tint = t[i.tint] ?? t.accent;
    return h_flex().id(`more-${i.id}`).h(46).flex_none().px(8).gap(11).items_center().rounded(8).cursor_pointer()
      .bg(i.on ? tint + "1c" : t.foreground + "00")
      .hover(s => s.bg(i.on ? tint + "26" : t.foreground + "0f"))
      .on_click(() => this.pick(i))
      .child(div().size(30).flex_none().rounded(8).bg(tint + "24").border_1().border_color(tint + "40")
        .flex().items_center().justify_center()
        .child(svg(i.icon).size(15).text_color(tint)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child(i.label))
        .child(div().text_size(11).text_color(t.dim).child(i.hint ?? "")))
      .child(i.on
        ? div().flex_none().px(7).h(18).rounded(9).bg(tint + "2e").text_size(10).font_semibold().text_color(tint).flex().items_center().child("Open")
        : svg("mods/omarchy-chrome/chevron-right.svg").size(12).flex_none().text_color(t.dim + "00"));
  }

  render() {
    const t = theme(), p = props();
    if (checking() || !p?.items) return div();
    const sections = SECTIONS.map(s => ({ ...s, items: p.items.filter(i => i.kind === s.kind) })).filter(s => s.items.length);
    return v_flex().size_full().p(6).rounded(12).border_1().border_color(t.foreground + "1a").bg(t.popover).shadow_lg()
      .children(sections.map(s => v_flex().flex_none()
        .child(div().h(26).flex_none().px(10).pt(8).text_size(10.5).font_semibold().text_color(t.dim).child(s.title))
        .children(s.items.map(i => this.row(i, t)))));
  }
}
