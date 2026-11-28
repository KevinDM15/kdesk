// Docker containers: through OrbStack when installed, else a plain Docker engine (engine.js). It asks `orbctl status`
// first, so it never wakes OrbStack by itself: stopped means a Start button (OrbStack) or a note, nothing else runs. Logs open as a live terminal pane (`docker logs -f`).
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, run, theme, window } from "herdr";
import { PROBE, parseProbe } from "./engine.js";

const EVERY = 10000;

function hostPorts(text) {
  const ports = new Set();
  for (const m of (text ?? "").matchAll(/(?:\d+\.\d+\.\d+\.\d+|\[::\]):(\d+)->/g)) ports.add(m[1]);
  return [...ports].join(", ");
}

export default class Docker extends View {
  init(_props, cx) {
    this.engine = "unknown"; this.rows = []; this.error = null; this.busy = new Set(); this.starting = false;
    this.refresh(cx);
    cx.timer.every(EVERY, cx => this.refresh(cx));
  }

  refresh(cx) {
    cx.spawn(async cx => {
      try {
        const s = await exec("sh", ["-c", PROBE], { timeout: 15000 }).catch(() => null);
        const found = parseProbe(s?.stdout);
        this.app = found.app; this.canStart = found.canStart;
        if (found.state !== "running") { this.engine = found.state; this.rows = []; }
        else {
          this.engine = "running";
          const r = await exec("docker", ["ps", "-a", "--format", "{{json .}}"], { timeout: 15000 });
          if (r.code !== 0) throw new Error((r.stderr || "docker failed").trim().split("\n")[0]);
          this.rows = r.stdout.split("\n").filter(Boolean).map(l => {
            const c = JSON.parse(l);
            return { id: c.ID, name: c.Names, image: c.Image, state: c.State, status: c.Status, ports: hostPorts(c.Ports) };
          }).sort((a, b) => (a.state === "running" ? 0 : 1) - (b.state === "running" ? 0 : 1) || a.name.localeCompare(b.name));
        }
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e).split("\n")[0]; }
      cx.notify();
    });
  }

  startEngine(cx) {
    this.starting = true; cx.notify();
    cx.spawn(async cx => {
      await exec("orbctl", ["start"], { timeout: 120000 }).catch(() => null);
      this.starting = false;
      this.refresh(cx);
    });
  }

  toggle(c, cx) {
    this.busy.add(c.id); cx.notify();
    cx.spawn(async cx => {
      await exec("docker", [c.state === "running" ? "stop" : "start", c.id], { timeout: 60000 }).catch(() => null);
      this.busy.delete(c.id);
      this.refresh(cx);
    });
  }

  logs(c) {
    run("pane.split", { direction: "right", argv: ["docker", "logs", "-f", "--tail", "200", c.id] });
  }

  button(id, label, t, onClick, accent) {
    return div().id(id).flex_none().px(8).py(2).text_size(11).bg(t.surface).text_color(accent ?? t.muted)
      .hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  row(c, t) {
    const up = c.state === "running", busy = this.busy.has(c.id);
    const dot = up ? t.ansi2 : c.state === "exited" ? t.dim : t.ansi3;
    return v_flex().id(`ct-${c.id}`).w_full().px(10).py(7).gap(3).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().size(8).flex_none().rounded(4).bg(dot))
        .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(up ? t.foreground : t.muted).child(c.name))
        .child(this.button(`log-${c.id}`, "Logs", t, () => this.logs(c)))
        .child(this.button(`tg-${c.id}`, busy ? "…" : up ? "Stop" : "Start", t, cx => { if (!busy) this.toggle(c, cx); }, up ? t.ansi1 : t.ansi2)))
      .child(h_flex().gap(8).pl(16).text_size(11).text_color(t.muted)
        .child(div().flex_1().min_w(0).truncate().child(c.image))
        .when(Boolean(c.ports), el => el.child(div().flex_none().text_color(t.accent).child(`:${c.ports}`)))
        .child(div().flex_none().text_color(t.dim).child(c.status)));
  }

  render(cx) {
    const t = theme();
    const note = msg => div().p(14).text_size(12).text_color(t.dim).child(msg);
    const head = h_flex().flex_none().px(10).py(8).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().text_size(12).text_color(t.muted).child(this.engine === "running" ? `${this.app} · ${this.rows.filter(r => r.state === "running").length}/${this.rows.length} running` : (this.app ?? (window()?.platform === "macos" ? "OrbStack" : "Docker"))))
      .child(div().flex_1())
      .child(this.button("dk-refresh", "Refresh", t, cx => this.refresh(cx)));
    let body;
    if (this.error) body = note(this.error);
    else if (this.engine === "unknown") body = note("Loading…");
    else if (this.engine === "missing") body = note("Docker is not installed");
    else if (this.engine === "denied") body = note("No permission to use Docker: add your user to the docker group, then log in again");
    else if (this.engine === "stopped" && !this.canStart) body = note("Docker is stopped. Start it (on Linux: sudo systemctl start docker)");
    else if (this.engine === "stopped") {
      body = v_flex().p(14).gap(10).child(div().text_size(12).text_color(t.dim).child("OrbStack is stopped."))
        .child(h_flex().child(this.button("dk-start", this.starting ? "Starting…" : "Start OrbStack", t, cx => { if (!this.starting) this.startEngine(cx); }, t.ansi2)));
    } else if (!this.rows.length) body = note("No containers");
    else body = v_flex().id("ct-list").flex_1().min_h(0).overflow_y_scrollbar().children(this.rows.map(c => this.row(c, t)));
    return v_flex().size_full().bg(t.chrome).child(head).child(body);
  }
}
