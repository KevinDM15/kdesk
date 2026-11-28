// Opens a normal Chrome window, Chromium on Linux if that is what there is (browser.js): a real browser.
// Herdr cannot embed a web view, so it is a separate window beside Herdr. Bound to the globe button of the
// top bar and to `mod.open:omarchy-launch-browser` (cmd-alt-b). The Playwright MCP plugin also drives a
// real Chrome, so what it opens and this behave the same.
// It does its work first and closes its own 1px overlay last: closing it cancels this copy's pending tasks.
import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, notify, checking, window } from "herdr";
import { browserArgv } from "./browser.js";

export default class LaunchBrowser extends View {
  init(_props, cx) {
    const overlay = props()?.overlay;
    if (checking() || !overlay) return;
    cx.spawn(async () => {
      try {
        const [cmd, args] = browserArgv(window()?.platform);
        const r = await exec(cmd, args, { timeout: 15000 }).catch(() => null);
        if (r?.code !== 0) notify({ title: "Cannot open Chrome", body: (r?.stderr || "Is Google Chrome installed?").trim().split("\n")[0], level: "error" });
      } finally { closeOverlay(overlay); }
    });
  }

  render() { return div(); }
}
