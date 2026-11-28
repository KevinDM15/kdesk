// Popup of the tab bar's GitHub account button (omarchy-tabs/ghbutton.js): the accounts gh has signed in, the active
// one marked; a click makes that account active with `gh auth switch`. That changes it for every terminal and for git
// pushes that go through gh, as typing the command would. props: { overlay, accounts: [{ host, login, active, args }] }
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, exec, notify, theme, checking } from "herdr";

export default class GhAccount extends View {
  init(_props, cx) {
    this.busy = null;
  }

  pick(account, cx) {
    const p = props();
    if (account.active || this.busy) return closeOverlay(p.overlay);
    this.busy = account.login; cx.notify();
    cx.spawn(async () => {
      try {
        const r = await exec("gh", account.args, { timeout: 15000 }).catch(e => ({ code: 1, stderr: String(e?.message ?? e) }));
        notify(r.code === 0 ? { title: "GitHub account", body: `Now using ${account.login}`, timeout: 2500 }
          : { title: "Could not switch the GitHub account", body: (r.stderr || "").trim().split("\n")[0], level: "error" });
      } finally { closeOverlay(p.overlay); }
    });
  }

  render() {
    const t = theme(), p = props();
    if (checking() || !p?.accounts) return div();
    const many = new Set(p.accounts.map(a => a.host)).size > 1;
    return v_flex().size_full().p(5).text_size(12.8)
      .child(div().px(9).pt(4).pb(6).text_size(10).text_color(t.dim).child("GITHUB ACCOUNT (gh)"))
      .children(p.accounts.map(a => h_flex().id(`gh-${a.host}-${a.login}`).h(30).px(9).gap(8).items_center().cursor_pointer()
        .hover(s => s.bg(t.foreground + "14"))
        .text_color(a.active ? t.accent : t.foreground)
        .on_click((_e, cx) => this.pick(a, cx))
        .child(div().w(10).flex_none().child(a.active ? "●" : ""))
        .child(div().flex_1().min_w(0).truncate().child(this.busy === a.login ? "Switching…" : a.login))
        .when(many, el => el.child(div().flex_none().text_size(10).text_color(t.dim).child(a.host)))));
  }
}
