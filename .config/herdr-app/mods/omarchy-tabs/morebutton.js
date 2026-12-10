// The tab bar's "More ▾" button (more.js says what is in it). While one of its items is open it shows that item's
// icon and name, lit, so the open panel or tab is still named on the bar. A click opens the list (omarchy-tabs-more).
import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { openOverlay } from "herdr";
import { moreCommands } from "./more.js";

const ROW = 30, PAD = 10;

export function moreButton(items, t, stop, idle, hov, sel) {
  if (!items.length) return null;
  const open = items.find(i => i.on);
  return h_flex().id("panel-more").h_full().px(12).gap(6).flex_none().items_center().rounded(0).border_l(1).border_color(t.border)
    .text_size(12).bg(open ? sel : idle).text_color(open ? t.foreground : t.muted)
    .hover(s => s.bg(open ? sel : hov)).on_mouse_down("left", stop)
    .on_click(() => openOverlay({ mod: "omarchy-tabs-more", kind: "popup", at: "pointer", width: 180, height: PAD + items.length * ROW, props: { items: items.map(i => ({ ...i, commands: moreCommands(i) })) } }))
    .when(Boolean(open), el => el.child(svg(open?.icon ?? "").size(14).flex_none()))
    .child(open ? open.label : "More")
    .child(svg("mods/omarchy-chrome/chevron-down.svg").size(12).flex_none().text_color(t.dim));
}
