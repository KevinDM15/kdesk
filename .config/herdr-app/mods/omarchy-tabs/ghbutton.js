// The tab bar's GitHub account button, left of the panel buttons: shows the gh account in use and opens the
// omarchy-gh-account popup to switch. It follows gh's folder, so a `gh auth switch` typed in a terminal shows too.
// A new module in the folder, so a mod update does not overwrite it; main.js only imports it (reapply.py).
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, readTextFile, watchFolder, openOverlay } from "herdr";
import { parseHosts, switchArgs, accountLabel } from "./ghaccount.js";

const GH_DIR = 'printf %s "${GH_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/gh}"';

// Called from init(): reads the accounts, then again each time something in gh's folder changes.
export function initGh(self, cx) {
  self.gh = [];
  cx.spawn(async cx => {
    const dir = (await exec("sh", ["-c", GH_DIR], { timeout: 5000 }).catch(() => null))?.stdout;
    if (!dir) return;
    for (;;) {
      const next = parseHosts(await readTextFile(`${dir}/hosts.yml`).catch(() => null));
      if (JSON.stringify(next) !== JSON.stringify(self.gh)) { self.gh = next; cx.notify(); }
      const changed = await watchFolder(dir).catch(() => null);
      if (!changed) await cx.sleep(60000);                // no gh folder yet: look again later
    }
  });
}

const ROW = 30, PAD = 40;

// null when gh has no account (or is not installed): the bar then shows nothing.
export function ghButton(self, t, stop, idle, hov) {
  const label = accountLabel(self.gh ?? []);
  if (!label) return null;
  const accounts = self.gh.map(a => ({ ...a, args: switchArgs(a) }));
  return h_flex().id("gh-account").h_full().px(12).gap(6).flex_none().items_center().rounded(0).border_l(1).border_color(t.border)
    .text_size(12).bg(idle).text_color(t.muted).cursor_pointer().hover(s => s.bg(hov).text_color(t.foreground))
    .on_mouse_down("left", stop)
    .on_click(() => openOverlay({ mod: "omarchy-gh-account", kind: "popup", at: "pointer", width: 250, height: PAD + accounts.length * ROW, props: { accounts } }))
    .child(svg("mods/omarchy-tabs/icons/github.svg").size(14).flex_none())
    .child(div().max_w(140).truncate().child(label));
}
