// USD/COP for the top bar, from open.er-api.com (ExchangeRate-API's free endpoint). The source publishes ONE rate
// a day, so this is the day's reference rate, not a live market quote; the arrow compares it with the previous
// day's rate. It asks at most every 2 hours (the provider asks for no more than about hourly) and keeps the last
// value in Herdr's shared state, so a restart does not ask again. The only thing sent is the request itself.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, shared, setShared } from "herdr";

const URL_API = "https://open.er-api.com/v6/latest/USD";
const KEY = "omarchy-fx.usdcop";
const EVERY = 2 * 60 * 60 * 1000;

// Colombian format: 3.498 (dot thousands, no decimals).
const money = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export default class Fx extends View {
  init(_props, cx) {
    this.failed = false;
    const saved = shared(KEY);
    if (!saved || Date.now() - (saved.fetchedAt ?? 0) > EVERY) this.refresh(cx);
    cx.timer.every(EVERY, cx => this.refresh(cx));
  }

  refresh(cx) {
    cx.spawn(async cx => {
      try {
        const res = await fetch(URL_API);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const rate = Number(data?.rates?.COP), day = Number(data?.time_last_update_unix);
        if (data?.result !== "success" || !Number.isFinite(rate) || !Number.isFinite(day)) throw new Error("unexpected answer");
        const old = shared(KEY) ?? {};
        // A new provider day: yesterday's rate becomes the reference for the arrow.
        const next = day !== old.day
          ? { rate, day, prevRate: old.rate ?? null, fetchedAt: Date.now() }
          : { ...old, rate, fetchedAt: Date.now() };
        setShared(KEY, next);
        this.failed = false;
      } catch { this.failed = true; }
      cx.notify();
    });
  }

  render() {
    const t = theme(), v = shared(KEY);
    if (!v?.rate) return h_flex().size_full().items_center().justify_end().px(10).text_size(12).text_color(t.dim).child(this.failed ? "USD/COP —" : "USD/COP …");
    const diff = v.prevRate ? (v.rate - v.prevRate) / v.prevRate * 100 : null;
    const arrow = diff === null || Math.abs(diff) < 0.005 ? null : diff > 0 ? "▲" : "▼";
    const color = diff > 0 ? t.ansi2 : t.ansi1;
    // A chip like the other status blocks of the top bar (sysmon, kdesk), at the start of its block: next to ~.
    return h_flex().size_full().items_center().justify_start().child(h_flex().h(22).px(9).gap(6).items_center().rounded(7).border_1().border_color(t.border).bg(t.foreground + "08")
      .child(div().flex_none().text_size(11).text_color(t.dim).child("USD/COP"))
      .child(div().flex_none().text_size(12).font_semibold().text_color(this.failed ? t.dim : t.foreground).child(money(v.rate)))
      .when(Boolean(arrow), el => el.child(div().flex_none().text_size(11).text_color(color)
        .child(`${arrow}${Math.abs(diff).toFixed(2).replace(".", ",")}%`))));
  }
}
