// The Changes panel's branch menu: a search box, the branches last used, then all of them. It replaces the panel's
// own toggleBranches/branchList on the instance, so main.js only needs one import and one call (reapply.py).
// `self.branches` keeps its meaning for the panel: an array while the menu is open, null when closed.
// A new module in the folder, so a mod update does not overwrite it.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec } from "herdr";
import { parseRefs, recentBranches, matching } from "./branchlist.js";

// Called from the panel's init() (a state cannot be created while rendering). `read`: git flags that write nothing.
export function initBranches(self, cx, read = []) {
  self.branchQuery = ""; self.branchSearching = false;
  self.branchSearch = InputState.new({ placeholder: "Search branches…" });
  self.branchSearch.on("change", (_e, cx) => { self.branchQuery = self.branchSearch.value(); cx.notify(); });
  self.branchSearch.on("focus", (_e, cx) => { self.branchSearching = true; cx.notify(); });
  self.branchSearch.on("blur", (_e, cx) => { self.branchSearching = false; cx.notify(); });
  // Enter switches to the first match.
  self.branchSearch.on("submit", (_e, cx) => {
    const query = self.branchQuery.trim();
    if (!query || !self.branches || self.busy || self.loading) return;
    const first = matching(self.branches, query).find(name => name !== self.sync?.branch);
    if (first) self.switchTo(first, cx);
  });
  self.toggleBranches = cx => toggle(self, cx, read);
  self.branchList = t => menu(self, t);
}

function toggle(self, cx, read) {
  if (self.branches) { self.branches = null; self.naming = false; cx.notify(); return; }
  if (!self.root) return;
  const root = self.root, on = self.on;
  const request = (self.branchRequest = (self.branchRequest ?? 0) + 1);
  const stale = () => self.branchRequest !== request || self.root !== root || self.on !== on || !self.branches;
  self.branches = []; self.recent = []; self.local = new Set();
  self.branchQuery = ""; self.branchSearch.set_value(""); self.branchSearch.focus();
  cx.spawn(async cx => {
    const git = args => exec("git", [...read, ...args], { cwd: root, on }).catch(e => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
    const [refs, log] = await Promise.all([
      git(["for-each-ref", "--sort=-committerdate", "--format=%(refname)", "refs/heads", "refs/remotes"]),
      git(["reflog", "show", "-n", "500", "--format=%gs", "HEAD"]),           // fails with no commits: no recents
    ]);
    if (stale()) return;
    const { names, local } = parseRefs(refs.stdout);
    self.branches = names.length ? names : null;
    self.local = local;
    self.recent = log.code === 0 ? recentBranches(log.stdout, local, self.sync?.branch) : [];
    if (refs.code !== 0) self.note = `Branches failed: ${refs.stderr.trim()}`;
    cx.notify();
  });
  cx.notify();
}

function row(self, t, name, section) {
  const current = self.sync?.branch;
  return h_flex().id(`${section}-${name}`).h(26).flex_none().px(12).gap(8).items_center().text_size(12)
    .text_color(name === current ? t.accent : t.foreground)
    .when(name !== current && !self.busy && !self.loading, e => e.cursor_pointer().hover(s => s.bg(t.foreground + "14"))
      .on_click((_e, cx) => self.switchTo(name, cx)))
    .child(div().w(10).flex_none().child(name === current ? "•" : ""))
    .child(div().flex_1().min_w(0).truncate().child(name))
    .when(!self.local.has(name), e => e.child(div().flex_none().text_size(10).text_color(t.dim).child("remote")));
}

function menu(self, t) {
  const query = self.branchQuery.trim(), found = matching(self.branches, query);
  const note = text => div().px(12).py(4).text_size(12).text_color(t.dim).child(text);
  const title = text => div().flex_none().px(12).pt(6).pb(2).text_size(10).text_color(t.dim).child(text);
  const rows = !self.branches.length ? [note("Loading branches…")]
    : query ? (found.length ? found.map(name => row(self, t, name, "branch")) : [note(`No branch matches “${query}”`)])
    : [
      ...(self.recent.length ? [title("RECENT"), ...self.recent.map(name => row(self, t, name, "recent")), title("ALL BRANCHES")] : []),
      ...found.map(name => row(self, t, name, "branch")),
    ];
  return v_flex().id("branch-menu").flex_none().border_b(1).border_color(t.border).bg(t.chrome)
    .child(h_flex().flex_none().px(10).pt(6).pb(4)
      .child(div().id("branch-search").flex_1().min_w(0).h(26).flex().items_center().border_1()
        .border_color(self.branchSearching ? t.accent : t.input).bg(t.background)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(self.branchSearch).w_full().h_full().px(8).items_center().text_size(12).text_color(t.foreground))))
    .child(self.naming
      ? h_flex().h(30).flex_none().px(10).gap(6).items_center()
        .child(div().id("new-branch-name").flex_1().min_w(0).h(24).px(8).flex().items_center().border_1().border_color(t.accent)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(self.branchInput).h_full().text_size(12).text_color(t.foreground)))
        .child(div().id("new-branch-create").h(24).px(10).flex().items_center().bg(t.accent).text_color(t.background).text_size(12)
          .cursor_pointer().on_click((_e, cx) => self.createBranch(cx)).child("Create"))
      : h_flex().id("new-branch").h(26).flex_none().px(12).gap(8).items_center().text_size(12).text_color(t.accent).cursor_pointer()
        .hover(s => s.bg(t.foreground + "14")).on_click((_e, cx) => { self.naming = true; self.branchInput.focus(); cx.notify(); })
        .child(div().w(10).flex_none().child("+")).child("New branch…"))
    .child(v_flex().id("branch-list").flex_none().max_h(300).overflow_y_scrollbar().pb(4).children(rows));
}
