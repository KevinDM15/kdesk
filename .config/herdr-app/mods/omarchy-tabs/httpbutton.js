// The tab bar's HTTP and DB buttons, after the panel buttons: goes to the space's HTTP tab (the omarchy-http mod), or opens
// one when there is none; lit while that tab is the one shown. A new module in the folder, so a mod update does not
// overwrite it; main.js only imports it (reapply.py).
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, panes, spaces } from "herdr";

function modTabButton(id, mod, label, icon, t, stop, idle, hov, sel) {
  const space = spaces().find(s => s.active);
  const tabs = space?.tabs ?? [];
  const pane = panes().find(p => p.mod === mod && tabs.some(tab => tab.id === p.tab));
  const on = Boolean(pane && tabs.find(tab => tab.id === pane.tab)?.active);
  return h_flex().id(id).h_full().px(12).gap(6).flex_none().items_center().rounded(0).border_l(1).border_color(t.border)
    .text_size(12).bg(on ? sel : idle).text_color(on ? t.foreground : t.muted)
    .hover(s => s.bg(on ? sel : hov)).on_mouse_down("left", stop)
    .on_click(() => (pane ? run("tab.select", { id: pane.tab }) : run("tab.new", { name: label, space: space?.id, mod, props: { space: space?.id } })))
    .child(svg(icon).size(14)).child(label);
}

export const httpButton = (t, stop, idle, hov, sel) =>
  modTabButton("panel-http", "omarchy-http", "HTTP", "mods/omarchy-tabs/icons/http.svg", t, stop, idle, hov, sel);
// The DB button: the space's database tab (the omarchy-db mod), the same way.
export const dbButton = (t, stop, idle, hov, sel) =>
  modTabButton("panel-db", "omarchy-db", "DB", "mods/omarchy-tabs/icons/db.svg", t, stop, idle, hov, sel);
