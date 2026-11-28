// Local TCP servers you own: what listens on which port, from which folder. Click opens it in the browser;
// Kill asks twice (click, then click again) before sending SIGTERM.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, home, theme } from "herdr";

const LIST = 'lsof -nP -a -u "$(id -un)" -iTCP -sTCP:LISTEN -F pcn 2>/dev/null';

function parseListeners(text) {
  const out = new Map();
  let pid = 0, cmd = "";
  for (const line of text.split("\n")) {
    const k = line[0], v = line.slice(1);
    if (k === "p") pid = Number(v);
    else if (k === "c") cmd = v;
    else if (k === "n" && !v.includes("->")) {
      const port = Number(v.slice(v.lastIndexOf(":") + 1));
      if (port) out.set(`${pid}:${port}`, { pid, cmd, port });
    }
  }
  return [...out.values()].sort((a, b) => a.port - b.port);
}

function parseCwds(text) {
  const map = {};
  let pid = 0;
  for (const line of text.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "n" && pid) map[pid] = line.slice(1);
  }
  return map;
}

export default class Ports extends View {
  init(_props, cx) {
    this.rows = []; this.error = null; this.loading = true; this.all = false; this.confirm = null;
    this.refresh(cx);
    cx.timer.every(8000, cx => this.refresh(cx));
  }

  refresh(cx) {
    cx.spawn(async cx => {
      try {
        const r = await exec("sh", ["-c", LIST], { timeout: 15000 });
        const rows = parseListeners(r.stdout);
        const pids = [...new Set(rows.map(x => x.pid))];
        let cwds = {};
        if (pids.length) {
          const c = await exec("lsof", ["-nP", "-a", "-d", "cwd", "-p", pids.join(","), "-Fpn"], { timeout: 15000 }).catch(() => null);
          cwds = parseCwds(c?.stdout ?? "");
        }
        this.rows = rows.map(x => ({ ...x, cwd: cwds[x.pid] ?? "" }));
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e).split("\n")[0]; }
      this.loading = false;
      cx.notify();
    });
  }

  kill(row, cx) {
    if (this.confirm !== row.pid) { this.confirm = row.pid; cx.notify(); return; }
    this.confirm = null;
    cx.spawn(async cx => {
      await exec("kill", [String(row.pid)]).catch(() => null);
      this.refresh(cx);
    });
    cx.notify();
  }

  row(r, t) {
    const askKill = this.confirm === r.pid;
    const cwd = r.cwd.startsWith(home()) ? `~${r.cwd.slice(home().length)}` : r.cwd;
    return v_flex().id(`port-${r.pid}-${r.port}`).w_full().px(10).py(7).gap(3).border_b(1).border_color(t.border)
      .hover(s => s.bg(t.raised))
      .on_click((_e, cx) => { this.confirm = null; cx.open_url(`http://localhost:${r.port}`); })
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().text_size(14).font_semibold().text_color(t.accent).child(`:${r.port}`))
        .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(r.cmd))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`pid ${r.pid}`))
        .child(div().id(`kill-${r.pid}-${r.port}`).flex_none().px(8).py(2).text_size(11)
          .bg(askKill ? t.ansi1 : t.surface).text_color(askKill ? t.background : t.muted)
          .hover(s => s.bg(t.ansi1).text_color(t.background))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.kill(r, cx); })
          .child(askKill ? "Sure?" : "Kill")))
      .child(div().text_size(11).text_color(t.muted).truncate().child(cwd || "—"));
  }

  render(cx) {
    const t = theme();
    const shown = this.all ? this.rows : this.rows.filter(r => r.cwd && r.cwd !== "/");
    const pill = (id, label, on) => div().id(`pf-${id}`).px(9).py(3).text_size(12).rounded(0)
      .bg(on ? t.selected : t.surface).text_color(on ? t.foreground : t.muted).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => { this.all = id === "all"; this.confirm = null; cx.notify(); }).child(label);
    const note = msg => div().p(14).text_size(12).text_color(t.dim).child(msg);
    return v_flex().size_full().bg(t.chrome)
      .child(h_flex().flex_none().px(10).py(8).gap(6).items_center().border_b(1).border_color(t.border)
        .child(pill("dev", "Dev", !this.all)).child(pill("all", "All", this.all))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(`${shown.length} listening`))
        .child(div().id("ports-refresh").px(8).py(3).text_size(12).text_color(t.muted).hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.refresh(cx); }).child("Refresh")))
      .child(this.error ? note(this.error)
        : this.loading && !this.rows.length ? note("Loading…")
        : !shown.length ? note(this.all ? "Nothing is listening" : "No dev servers running (All shows system ones)")
        : v_flex().id("ports-list").flex_1().min_h(0).overflow_y_scrollbar().children(shown.map(r => this.row(r, t))));
  }
}
