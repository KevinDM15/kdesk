// Now playing on Spotify (macOS): cover (also as a faint background), scrolling title, artist, a progress
// bar you can click to seek, transport buttons, shuffle / repeat and a volume bar.
// It asks `pgrep` first and only talks to Spotify when it is already running, so it never launches it.
// The cover is downloaded once per track into the hidden .cache/ folder (a visible file in the mod's folder
// would hot-reload the mod) and shown from there.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, appHome, readTextFile, writeTextFile, shared, setShared } from "herdr";
import { bmpPixels, pickAccent, withAccent } from "./accent.js";
import { window } from "herdr";
import { playerFor } from "./player.js";

// The cover's colour becomes the Herdr accent (colors.accent in settings.json). `ACCENT` holds what this mod
// wrote and the accent the person had, so it can be given back; ACCENT_OFF is the on/off switch ("color" pill).
const ACCENT = "omarchy-spotify.accent", ACCENT_OFF = "omarchy-spotify.accent.off";

const TICK = 1000; // while playing; paused or closed checks every 3rd tick

const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const slug = id => id.replace(/[^A-Za-z0-9]/g, "").slice(-24) || "cover";
const clamp01 = n => Math.max(0, Math.min(1, n));

export default class Spotify extends View {
  init(_props, cx) {
    this.state = "unknown"; // unknown | closed | stopped | playing | paused
    this.track = null; this.cover = null; this.pos = 0; this.at = Date.now();
    this.shuffle = false; this.repeat = false; this.volume = 50;
    this.tick = 0; this.busy = false; this.box = {}; this.tw = {}; this.card = { width: 0, height: 0 };
    this.accentColor = null; this.accentBusy = false; this.accentDirty = false;
    this.refresh(cx);
    cx.timer.every(TICK, cx => {
      this.tick++;
      if (this.state === "playing" || this.state === "unknown" || this.tick % 3 === 0) this.refresh(cx);
    });
  }

  refresh(cx, force) {
    if (this.busy && !force) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const player = playerFor(window()?.platform);
        const up = await exec(...player.running, { timeout: 5000 }).catch(() => null);
        if (up?.code !== 0) { this.state = "closed"; this.track = null; this.giveAccentBack(); cx.notify(); return; }
        const r = await exec(...player.read, { timeout: 10000 }).catch(() => null);
        const out = (r?.stdout ?? "").trim();
        if (!out || out === "stopped") { this.state = "stopped"; this.track = null; this.giveAccentBack(); cx.notify(); return; }
        const [name, artist, st, pos, dur, art, id, shuf, rep, vol] = out.split("\t");
        this.state = st === "playing" ? "playing" : "paused";
        this.pos = Number(String(pos).replace(",", ".")) || 0; this.at = Date.now();
        this.shuffle = shuf === "true"; this.repeat = rep === "true";
        this.volume = Math.max(0, Math.min(100, Number(vol) || 0));
        const next = { id, name, artist, dur: (Number(dur) || 0) / 1000 };
        if (id !== this.track?.id) {
          this.track = next; this.cover = null; cx.notify();
          await this.fetchCover(art, id);
        } else this.track = next;
      } catch { /* keep the last state */ } finally { this.busy = false; }
      cx.notify();
    });
  }

  async fetchCover(url, id) {
    if (!url?.startsWith("https://")) return;
    const rel = `mods/omarchy-spotify/.cache/${slug(id)}.jpg`;
    const home = (await exec("sh", ["-c", 'printf %s "$HOME"']).catch(() => null))?.stdout ?? "";
    const file = `${home}/.config/herdr-app/${rel}`;
    const have = await exec("test", ["-s", file]).catch(() => null);
    if (have?.code !== 0) {
      await exec("mkdir", ["-p", `${home}/.config/herdr-app/mods/omarchy-spotify/.cache`]).catch(() => null);
      const r = await exec("curl", ["-sfL", "--max-time", "10", "-o", file, url], { timeout: 15000 }).catch(() => null);
      if (r?.code !== 0) return;
    }
    if (this.track?.id === id) { this.cover = rel; this.updateAccent(); }
  }

  accentOn() { return shared(ACCENT_OFF) !== true; }

  // The cover's colour, from a 16x16 BMP that sips makes in the hidden cache folder (read back as hex text).
  async coverAccent() {
    if (!this.cover) return null;
    const root = (await exec("sh", ["-c", 'printf %s "$HOME"']).catch(() => null))?.stdout ?? "";
    const base = `${root}/.config/herdr-app`;
    const r = await exec("sh", ["-c", playerFor(window()?.platform).thumb, "sh",
      `${base}/${this.cover}`, `${base}/mods/omarchy-spotify/.cache/_accent.bmp`], { timeout: 10000 }).catch(() => null);
    const hex = (r?.stdout ?? "").replace(/\s+/g, "");
    if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) return null;
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return pickAccent(bmpPixels(bytes));
  }

  async updateAccent() {
    this.accentColor = this.accentOn() ? await this.coverAccent() : null;
    this.accentDirty = true;
    this.syncAccent();
  }

  giveAccentBack() {
    if (!shared(ACCENT)?.mine) return; // nothing of ours to give back: no file read
    this.accentColor = null; this.accentDirty = true;
    this.syncAccent();
  }

  // Writes the wanted accent into settings.json, one write at a time. writeTextFile only writes if the file still
  // is what was read, so a change the app made meanwhile is never overwritten (it retries a few times).
  async syncAccent() {
    if (this.accentBusy) return;
    this.accentBusy = true;
    try {
      for (let attempt = 0; this.accentDirty && attempt < 4; attempt++) {
        this.accentDirty = false;
        const path = `${appHome()}/settings.json`;
        const text = await readTextFile(path).catch(() => null);
        if (text == null) break;
        const want = this.accentOn() ? this.accentColor : null;
        const res = withAccent(text, want, shared(ACCENT) ?? {});
        if (!res) continue;
        if (res.text !== text) {
          // kdesk's settings.json filter reads this note to tell a cover's accent from one set by hand. It goes
          // first: Herdr writes shared.json only seconds later, and a check in that gap would see a change.
          const markPath = `${appHome()}/spotify-accent.json`;
          const mark = JSON.stringify({ mine: res.state.mine, prev: shared(ACCENT)?.mine ?? null, orig: res.state.orig }) + "\n";
          await writeTextFile(markPath, mark, await readTextFile(markPath).catch(() => null)).catch(() => {});
          const ok = await writeTextFile(path, res.text, text).then(() => true, () => false);
          if (!ok) { this.accentDirty = true; continue; }
        }
        setShared(ACCENT, res.state);
      }
    } finally { this.accentBusy = false; }
  }

  toggleAccent(cx) {
    setShared(ACCENT_OFF, this.accentOn());
    this.updateAccent();
    cx.notify();
  }

  // `action` is one of player.js's; the local state was already updated.
  tell(action, cx, value, settle) {
    cx.spawn(async cx => {
      await exec(...playerFor(window()?.platform).control(action, value), { timeout: 8000 }).catch(() => null);
      this.refresh(cx, true);
      if (settle) { await exec("sleep", ["0.4"]).catch(() => null); this.refresh(cx, true); }
    });
  }

  nowPos() {
    const tr = this.track;
    return Math.min(tr?.dur || this.pos, this.pos + (this.state === "playing" ? (Date.now() - this.at) / 1000 : 0));
  }

  togglePlay(cx) {
    if (this.track) { this.pos = this.nowPos(); this.at = Date.now(); this.state = this.state === "playing" ? "paused" : "playing"; cx.notify(); }
    this.tell("playpause", cx);
  }

  seek(frac, cx) {
    if (!this.track?.dur) return;
    this.pos = Math.round(frac * this.track.dur); this.at = Date.now(); cx.notify();
    this.tell("seek", cx, this.pos);
  }

  setVolume(frac, cx) {
    this.volume = Math.round(frac * 100); cx.notify();
    this.tell("volume", cx, this.volume);
  }

  // Text that slides to show its end and back when it does not fit. Both widths are measured by the layout
  // (`on_size_change`), and the swing runs natively, so no timer redraws the window for it.
  scroller(id, text, style) {
    const box = this.box[id] ?? 0, over = Math.ceil((this.tw[id] ?? 0) - box);
    const measure = (key) => (size, cx) => { if (Math.abs(size.width - (this[key][id] ?? 0)) > 1) { this[key][id] = size.width; cx.notify(); } };
    let label = style(div().whitespace_nowrap().child(text)).absolute().left(0).top(0).on_size_change(measure("tw"));
    if (box > 0 && over > 2) label = label.loop("left", { from: 0, to: -(over + 6), period: Math.max(4000, Math.min(24000, over * 110)) });
    return div().id(`sp-${id}`).relative().overflow_hidden().w_full().h(17).on_size_change(measure("box")).child(label);
  }

  // A bar you click: the press carries its position inside the bar and the bar's width.
  slider(id, frac, t, onPick, fill = t.accent) {
    const pct = `${clamp01(frac) * 100}%`;
    return div().id(id).relative().flex_1().h(12).cursor_pointer()
      .on_mouse_down("left", (e, cx) => {
        const w = e.bounds?.width, x = e.local_position?.x;
        if (w > 0 && typeof x === "number") onPick(clamp01(x / w), cx);
      })
      .child(div().absolute().left(0).top(4.5).w_full().h(3).bg(t.border))
      .child(div().absolute().left(0).top(4.5).h(3).w(pct).bg(fill))
      .child(div().absolute().left(pct).top(2).ml(-4).size(8).rounded(4).bg(t.foreground));
  }

  // Ten blocks like a level meter; each block is a click that sets that level (clicking the last lit one
  // steps down, so 0 is reachable). Looks nothing like the progress bar on purpose.
  segments(id, level, t, onPick) {
    const lit = Math.round(level / 10);
    return h_flex().id(id).flex_1().h(12).gap(2).items_center().children(Array.from({ length: 10 }, (_, i) =>
      div().id(`${id}-${i}`).flex_1().h(8).cursor_pointer().bg(i < lit ? t.foreground : t.border)
        .hover(s => s.bg(i < lit ? t.foreground : t.dim))
        .on_click((_e, cx) => onPick(i + 1 === lit ? i * 10 : (i + 1) * 10, cx))));
  }

  button(id, icon, t, onClick, { big = false, on = false } = {}) {
    return div().id(id).flex_none().size(big ? 26 : 22).flex().items_center().justify_center().cursor_pointer()
      .text_color(on ? t.accent : big ? t.foreground : t.muted).hover(s => s.bg(t.hover).text_color(on ? t.accent : t.foreground))
      .on_click((_e, cx) => onClick(cx)).child(svg(icon).size(big ? 15 : 13));
  }

  render() {
    const t = theme();
    const measureCard = (size, cx) => {
      if (Math.abs(size.width - this.card.width) > 1 || Math.abs(size.height - this.card.height) > 1) { this.card = size; cx.notify(); }
    };
    // The card is resizable (both width and height), so it picks a layout from the room it has and drops things in
    // order of importance: volume, then progress, then the cover row, then everything but play/pause.
    //   W < 72            play/pause only
    //   H < 56            one line: title + play/pause
    //   H < 96 or W < 120 one row: cover + (title/artist) + play/pause [+ next]
    //   otherwise         cover row, progress (H >= 112), controls, volume (H >= 134); W < 170 drops shuffle/repeat,
    //                     the times and the volume's label.
    // Before the first measurement it assumes the designed size (194 x 150).
    const { width: cw, height: ch } = this.card;
    const W = cw || 194, H = ch || 150;
    const pad = H < 90 || W < 120 ? 6 : 8;
    const frame = body => v_flex().id("sp-card").size_full().bg(t.chrome).p(pad).gap(6).on_size_change(measureCard).child(body);
    if (this.state === "unknown") return frame(div().text_size(11).text_color(t.dim).child(W >= 90 ? "Spotify…" : "…"));
    if (this.state === "closed" || this.state === "stopped") {
      return frame(h_flex().gap(8).items_center().min_w(0)
        .child(svg("mods/omarchy-spotify/note.svg").size(16).flex_none().text_color(t.dim))
        .when(W >= 90, el => el.child(div().truncate().text_size(12).text_color(t.dim).child(this.state === "closed" ? "Spotify is closed" : "Nothing playing"))));
    }
    const tr = this.track, playing = this.state === "playing";
    const now = this.nowPos();
    const frac = tr.dur > 0 ? clamp01(now / tr.dur) : 0;
    const coverOf = size => this.cover
      ? image(this.cover).size(size).flex_none()
      : div().size(size).flex_none().flex().items_center().justify_center().bg(t.surface).child(svg("mods/omarchy-spotify/note.svg").size(Math.round(size * 0.38)).text_color(t.dim));
    const titleOf = () => this.scroller("title", tr.name, d => d.text_size(12).font_semibold().text_color(t.foreground));
    const play = this.button("sp-toggle", playing ? "mods/omarchy-spotify/pause.svg" : "mods/omarchy-spotify/play.svg", t, cx => this.togglePlay(cx), { big: true });
    const prev = this.button("sp-prev", "mods/omarchy-spotify/prev.svg", t, cx => this.tell("previous", cx, undefined, true));
    const next = this.button("sp-next", "mods/omarchy-spotify/next.svg", t, cx => this.tell("next", cx, undefined, true));
    // The same cover, square across the card's width and cropped by the card, very faint behind everything.
    const backdrop = this.cover && cw > 0 && H >= 56 && W >= 72
      ? image(this.cover).absolute().left(0).top(-Math.max(0, (cw - ch) / 2)).w(cw).h(cw).opacity(0.16)
      : null;
    const root = body => div().id("sp-card").relative().overflow_hidden().size_full().bg(t.chrome).on_size_change(measureCard)
      .when(Boolean(backdrop), el => el.child(backdrop)).child(body);

    if (W < 72) return root(h_flex().size_full().items_center().justify_center().child(play));
    if (H < 56) {
      return root(h_flex().size_full().items_center().gap(6).px(pad)
        .child(div().flex_1().min_w(0).child(titleOf())).child(play));
    }
    if (H < 96 || W < 120) {
      return root(h_flex().size_full().items_center().gap(8).px(pad)
        .child(coverOf(36))
        .child(W >= 120
          ? v_flex().flex_1().min_w(0).gap(1).child(titleOf()).child(div().truncate().text_size(11).text_color(t.muted).child(tr.artist))
          : div().flex_1())
        .child(play)
        .when(W >= 150, el => el.child(next)));
    }

    const wide = W >= 170, showProg = H >= 112, showVol = H >= 134;
    return root(v_flex().size_full().p(pad).gap(5)
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(coverOf(W >= 150 ? 48 : 40))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(titleOf())
          .child(div().truncate().text_size(11).text_color(t.muted).child(tr.artist))
          .child(h_flex().items_center().gap(6)
            .child(div().flex_none().text_size(10).text_color(playing ? t.ansi2 : t.dim).child(playing ? "Playing" : "Paused"))
            .child(div().flex_1())
            .when(W >= 150, el => el.child(div().id("sp-accent").flex_none().px(5).text_size(10).cursor_pointer()
              .text_color(this.accentOn() ? t.accent : t.dim).hover(s => s.text_color(t.foreground))
              .on_click((_e, cx) => this.toggleAccent(cx)).child(wide ? (this.accentOn() ? "color ●" : "color ○") : (this.accentOn() ? "●" : "○")))))))
      .when(showProg, el => el.child(h_flex().gap(6).items_center()
        .when(wide, e => e.child(div().flex_none().text_size(10).text_color(t.dim).child(clock(now))))
        .child(this.slider("sp-seek", frac, t, (f, cx) => this.seek(f, cx)))
        .when(wide, e => e.child(div().flex_none().text_size(10).text_color(t.dim).child(clock(tr.dur))))))
      .child(h_flex().gap(2).items_center().justify_center()
        .when(wide, el => el.child(this.button("sp-shuffle", "mods/omarchy-spotify/shuffle.svg", t, cx => { this.shuffle = !this.shuffle; cx.notify(); this.tell("shuffle", cx, this.shuffle); }, { on: this.shuffle })))
        .child(prev).child(play).child(next)
        .when(wide, el => el.child(this.button("sp-repeat", "mods/omarchy-spotify/repeat.svg", t, cx => { this.repeat = !this.repeat; cx.notify(); this.tell("repeat", cx, this.repeat); }, { on: this.repeat }))))
      .when(showVol, el => el.child(h_flex().gap(6).items_center()
        .when(wide, e => e.child(div().flex_none().w(22).text_size(10).text_color(t.dim).child("vol")))
        .child(this.segments("sp-volume", this.volume, t, (v, cx) => this.setVolume(v / 100, cx)))
        .when(wide, e => e.child(div().flex_none().w(26).text_size(10).text_color(t.dim).child(`${this.volume}%`))))));
  }
}
