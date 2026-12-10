// Popup of the tab bar's "More" button (omarchy-tabs/morebutton.js): the side panels and tabs that are not pinned to
// the bar, the open one marked. Picking one runs its commands, as more.js built them (open it, go to it, or close the open panel).
// props: { overlay, items: [{ id, label, icon, on, commands: [[name, args]] }] } (built by omarchy-tabs/more.js)
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, checking } from "herdr";

export default class TabsMore extends View {
  pick(item) {
    closeOverlay(props().overlay);
    for (const [name, args] of item.commands) run(name, args);
  }

  render() {
    const t = theme(), p = props();
    if (checking() || !p?.items) return div();
    return v_flex().size_full().p(5).text_size(12.8)
      .children(p.items.map(i => h_flex().id(`more-${i.id}`).h(30).px(9).gap(8).items_center().cursor_pointer()
        .hover(s => s.bg(t.foreground + "14"))
        .text_color(i.on ? t.accent : t.foreground)
        .on_click(() => this.pick(i))
        .child(svg(i.icon).size(14).flex_none())
        .child(div().flex_1().min_w(0).child(i.label))
        .when(i.on, el => el.child(div().flex_none().text_size(10).text_color(t.dim).child("open")))));
  }
}
