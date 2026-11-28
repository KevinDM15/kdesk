// Herdr's own memory and CPU, for the top bar: the window plus herdr-core (not the programs running inside
// your terminals). Memory is macOS's `footprint` (what the system charges the process, GPU memory included),
// CPU is `ps` %cpu summed over those processes (100% = one core). Read every 3 seconds with one shell call.
// The window is found with $PPID (the shell is its child): pgrep skips a process's own ancestors.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, theme } from "herdr";
import { SCRIPT, parse } from "./usage.js";

const EVERY = 3000;
export default class Sysmon extends View {
  init(_props, cx) {
    this.cpu = null; this.mb = null;
    this.refresh(cx);
    cx.timer.every(EVERY, cx => this.refresh(cx));
  }

  refresh(cx) {
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", SCRIPT], { timeout: 10000 }).catch(() => null);
      if (!r || r.code !== 0) return;
      const { cpu, mb } = parse(r.stdout);
      const same = this.mb !== null && Math.round(mb) === Math.round(this.mb) && Math.round(cpu) === Math.round(this.cpu);
      this.cpu = cpu; this.mb = mb;
      if (!same) cx.notify();
    });
  }

  render() {
    const t = theme();
    if (this.mb === null) return h_flex().size_full().items_center().justify_start().px(10).text_size(12).text_color(t.dim).child("…");
    const ram = this.mb >= 1024 ? `${(this.mb / 1024).toFixed(1)} GB` : `${Math.round(this.mb)} MB`;
    const ramColor = this.mb > 1500 ? t.ansi1 : this.mb > 800 ? t.ansi3 : t.foreground;
    const cpuColor = this.cpu > 120 ? t.ansi1 : this.cpu > 60 ? t.ansi3 : t.foreground;
    const part = (label, value, color) => h_flex().flex_none().gap(5).items_center()
      .child(div().text_size(11).text_color(t.dim).child(label))
      .child(div().text_size(12).text_color(color).child(value));
    // Starts at the left of its block, right after the dollar block: the two read as one group, with a thin divider.
    return h_flex().size_full().items_center().justify_start().gap(14).px(10)
      .child(div().flex_none().text_size(12).text_color(t.border).child("│"))
      .child(part("RAM", ram, ramColor))
      .child(part("CPU", `${Math.round(this.cpu)}%`, cpuColor));
  }
}
