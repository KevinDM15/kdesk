// The Changes panel's side of diff comments: click a line to comment it, then send them all to an agent of the space.
// view.composing is the line being commented; the comments live in shared state, one list per repository.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, spaces, hc, shared, setShared, notify } from "herdr";
import { canComment, commentFor, idOf, put, drop, sorted, message, targets } from "./comments.js";

const KEY = "omarchy-changes.comments";
const repoOf = (view) => `${view.on ?? ""}:${view.root}`;
const listOf = (repo) => shared(KEY)?.[repo] ?? [];

function save(repo, list) {
  const all = { ...(shared(KEY) ?? {}) };
  if (list.length) all[repo] = list;
  else delete all[repo];
  setShared(KEY, all);
}

export function initComments(view) {
  view.composing = null;
  view.commentInput = InputState.new({ placeholder: "What should the agent change here?" });
  view.commentInput.on("submit", (_e, cx) => add(view, cx));
}

function compose(view, comment, cx) {
  view.composing = { ...comment, repo: repoOf(view) };
  view.commentInput.set_value(comment.text);
  view.commentInput.focus();
  cx.notify();
}

export function closeComposer(view, cx) {
  view.composing = null;
  view.commentInput.set_value("");
  view.handle.focus();
  cx.notify();
}

function add(view, cx) {
  const c = view.composing;
  if (!c) return;
  const { repo, ...comment } = c;
  save(repo, put(listOf(repo), { ...comment, text: view.commentInput.value().trim() }));
  closeComposer(view, cx);
}

// Read once per render: diff rows are drawn by the list later, where the app's state can't be read.
export function loadComments(view) {
  view.comments = view.root ? listOf(repoOf(view)) : [];
}

export function rowClicked(view, row, cx) {
  if (!row || !canComment(row) || !view.open) return;
  const found = view.comments?.find((c) => c.id === idOf(view.open, row));
  compose(view, found ?? commentFor(view.open, row, ""), cx);
}

// A diff row, tinted with the accent when it has a comment. In the virtual list (not wrapped) a row can't have its
// own click listener (the whole diff goes blank): the list's on_item_click calls rowClicked there.
export function commentable(view, t, row, el, wrap) {
  if (!canComment(row) || !view.open) return el;
  const path = view.open, id = idOf(path, row);
  const found = view.comments?.find((c) => c.id === id);
  return h_flex().id(`diffline-${id}`).w_full().flex_none().cursor_pointer()
    .when(Boolean(found), (e) => e.bg(t.accent + "66").tooltip(found.text))
    .when(!found, (e) => e.hover((s) => s.bg(t.foreground + "14")))
    .when(wrap, (e) => e.on_click((_e, cx) => rowClicked(view, row, cx)))
    .child(el);
}

function send(view, repo, agent, cx) {
  const list = listOf(repo);
  if (!list.length || !agent || view.sending) return;
  view.sending = true;
  view.note = null;
  cx.spawn(async (cx) => {
    try {
      // hc send refuses a blocked agent, so this never answers a permission question for the person.
      const r = await hc(["send", agent.address, message(list)]);
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
      save(repo, listOf(repo).filter((c) => !list.some((s) => s.id === c.id && s.text === c.text)));
      notify({ title: "Changes", body: `${list.length === 1 ? "Comment" : `${list.length} comments`} sent to ${agent.tab_name}`, level: "success" });
    } catch (e) { view.note = `Send failed: ${e.message ?? e}`; }
    finally { view.sending = false; cx.notify(); }
  });
  cx.notify();
}

const button = (t, id, label, onClick, primary) => div().id(id).h(26).px(10).flex().flex_none().items_center().rounded(6).text_size(11).cursor_pointer()
  .border_1().border_color(primary ? t.accent : t.border).bg(primary ? t.accent : t.foreground + "0a")
  .text_color(primary ? t.background : t.muted).on_click((_e, cx) => onClick(cx)).child(label);

function composer(view, t) {
  const c = view.composing;
  return v_flex().flex_none().gap(5).px(10).py(8).border_t(1).border_color(t.border)
    .child(h_flex().gap(8).text_size(11)
      .child(div().flex_none().text_color(t.accent).child(`${c.path.split("/").pop()}:${c.line}`))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(c.code)))
    .child(div().id("comment-input").h(30).px(8).flex().items_center().rounded(6).border_1().border_color(t.accent)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(Input.new(view.commentInput).h_full().text_size(12).text_color(t.foreground)))
    .child(h_flex().gap(6).items_center()
      .child(div().flex_1().text_size(10).text_color(t.dim).child("Enter to add, Esc to cancel"))
      .child(button(t, "comment-cancel", "Cancel", (cx) => closeComposer(view, cx)))
      .child(button(t, "comment-add", "Add comment", (cx) => add(view, cx), true)));
}

function pending(view, t, repo, list) {
  const space = spaces().find((s) => s.active);
  const to = targets(agents(), space?.id);
  const agent = to.find((a) => a.address === view.target) ?? to[0];
  return v_flex().flex_none().gap(6).px(10).py(8).border_t(1).border_color(t.border)
    .child(v_flex().id("comment-list").max_h(92).overflow_y_scrollbar().children(sorted(list).map((c) =>
      h_flex().id(`comment-${c.id}`).h(22).flex_none().gap(8).items_center().text_size(11).rounded(4).cursor_pointer()
        .hover((s) => s.bg(t.foreground + "14")).tooltip(c.text).on_click((_e, cx) => compose(view, c, cx))
        .child(div().flex_none().text_color(t.accent).child(`${c.path.split("/").pop()}:${c.line}`))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(c.text))
        .child(div().id(`comment-drop-${c.id}`).flex_none().px(6).text_color(t.dim).hover((s) => s.text_color(t.ansi1))
          .on_click((_e, cx) => { cx.stop_propagation(); save(repo, drop(listOf(repo), c.id)); cx.notify(); }).child("×")))))
    // Which agent gets them, when the space has more than one.
    .when(to.length > 1, (e) => e.child(h_flex().flex_wrap().gap(4).children(to.map((a) =>
      div().id(`comment-to-${a.address}`).h(22).px(8).flex().items_center().rounded(6).text_size(10).cursor_pointer().border_1()
        .border_color(a === agent ? t.accent : t.border).text_color(a === agent ? t.foreground : t.dim)
        .on_click((_e, cx) => { view.target = a.address; cx.notify(); }).child(a.tab_name)))))
    .child(h_flex().gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim)
        .child(agent ? `${list.length} ${list.length === 1 ? "comment" : "comments"} for ${agent.tab_name}` : "No agent in this space"))
      .child(button(t, "comment-clear", "Clear", (cx) => { save(repo, []); cx.notify(); }))
      .when(Boolean(agent), (e) => e.child(button(t, "comment-send", view.sending ? "Sending…" : "Send to agent", (cx) => send(view, repo, agent, cx), true))));
}

// What goes under the diff: the line being commented, else the comments waiting to be sent; nothing without either.
export function commentBar(view, t) {
  if (!view.root) return null;
  const repo = repoOf(view), list = listOf(repo);
  if (view.composing?.repo === repo) return composer(view, t);
  return list.length ? pending(view, t, repo, list) : null;
}
