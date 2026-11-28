// Preview of a file inside the Files panel (images, Markdown and text, here or on an ssh machine): images as pictures, Markdown rendered (with a Source switch), other
// text as read-only code. Asked from the right-click menu ("Preview", shared key omarchy-files.preview) and shown in
// place of the list, with a back arrow. image() only reads from Herdr's own folder, so a picture is copied to
// data/preview for the time it is shown (from an ssh machine: fetched in pieces, see rimage.js) and removed afterwards. A new module in the folder, so a mod update does not
// overwrite it.
import { div, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { exec, shared, readTextFile, appHome, theme, settings } from "herdr";
import { openInNvim } from "./nvim.js";
import { fetchRemoteImage } from "./rimage.js";

export const PREVIEW_KEY = "omarchy-files.preview";
const IMAGES = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"]);
const MARKDOWN = new Set(["md", "markdown", "mdx"]);
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const TEXT_MAX = 400000, IMAGE_MAX = 25 * 1024 * 1024;
const DIR = () => `${appHome()}/data/preview`;

export const previewing = self => Boolean(self.pv);
const isImage = abs => IMAGES.has(abs.includes(".") ? abs.split(".").pop().toLowerCase() : "");

// What a click on a file does: pictures open in the preview (nvim would show their bytes), anything else in nvim,
// on this computer or on the ssh machine the panel is showing.
export function openFile(self, abs, cx) {
  // A content-search result opens in nvim at its first match (click or Enter), whatever the file type.
  const hit = self.query?.trim() && self.found?.byText ? self.found.hits?.[abs.slice(self.found.root.length + 1)] : null;
  if (hit) openInNvim(abs, self.on, hit.lines[0].line);
  else if (isImage(abs)) { openPreview(self, abs, cx); cx.notify(); }   // a click is an event, so notify is allowed (not in render)
  else openInNvim(abs, self.on);
}
const baseName = p => p.slice(p.lastIndexOf("/") + 1);

function dropStaged(self) {
  const f = self.pv?.staged;
  if (f) exec("rm", ["-f", "--", `${appHome()}/${f}`]).catch(() => null);
}

export function closePreview(self, cx) {
  dropStaged(self);
  self.pv?.editor?.release();
  self.pv = null;
  cx?.notify();
}

// Reads the request the menu left in shared state (once per request) and opens it.
export function consumePreview(self, cx) {
  const want = shared(PREVIEW_KEY);
  if (!want?.abs || want.at === self.previewAt) return;
  self.previewAt = want.at;
  openPreview(self, want.abs, cx);
}

function editorFor(abs, text) {
  const t = theme(), ext = abs.includes(".") ? abs.split(".").pop().toLowerCase() : "txt";
  return EditorState.new({ language: LANG[ext] ?? ext, readonly: true, font_family: settings().font_family, font_size: 12,
    value: text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}\n… (file truncated)` : text,
    syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
}

export function openPreview(self, abs, cx) {
  closePreview(self);
  const ext = abs.includes(".") ? abs.split(".").pop().toLowerCase() : "";
  // Called while the panel renders (a request arrived), so no cx.notify() here: this render already shows the state.
  const on = self.on ?? null;
  const pv = (self.pv = { abs, on, kind: "loading", name: baseName(abs), source: false });
  cx.spawn(async cx => {
    try {
      if (IMAGES.has(ext) && on) {                         // an ssh machine: fetch it here first (rimage.js)
        const name = `p-${Date.now().toString(36)}.${ext}`;
        await exec("mkdir", ["-p", "--", DIR()]);
        pv.staged = `data/preview/${name}`;                 // set first, so closing the preview mid-transfer cleans up
        const got = await fetchRemoteImage(exec, on, abs, `${appHome()}/${pv.staged}`, { cancelled: () => self.pv !== pv });
        if (got.cancelled) { dropStaged({ pv }); return; }
        if (got.error) { dropStaged({ pv }); pv.staged = null; pv.kind = "error"; pv.error = got.error; return; }
        pv.size = got.size; pv.kind = "image";
        return;
      }
      if (IMAGES.has(ext)) {
        const size = Number((await exec("sh", ["-c", 'wc -c < "$1"', "_", abs]).catch(() => null))?.stdout?.trim() ?? 0);
        if (size > IMAGE_MAX) { pv.kind = "error"; pv.error = "Image too large to preview (over 25 MB)"; return; }
        const name = `p-${Date.now().toString(36)}.${ext}`;
        await exec("mkdir", ["-p", "--", DIR()]);
        const r = await exec("cp", ["-f", "--", abs, `${DIR()}/${name}`]);
        if (r.code !== 0) { pv.kind = "error"; pv.error = "Could not read this image"; return; }
        pv.staged = `data/preview/${name}`; pv.size = size; pv.kind = "image";
        if (self.pv !== pv) dropStaged({ pv });             // closed while copying
        return;
      }
      const text = await readTextFile(abs, on ? { on } : undefined);
      if (text === null) { pv.kind = "error"; pv.error = "This file is no longer available"; return; }
      if (text.includes("\0")) { pv.kind = "error"; pv.error = "Binary file · no preview"; return; }
      pv.text = text;
      pv.kind = MARKDOWN.has(ext) ? "markdown" : "text";
      if (pv.kind === "text") pv.editor = editorFor(abs, text);
    } catch { pv.kind = "error"; pv.error = "Cannot preview this file (binary, too large, or unreadable)"; }
    finally { cx.notify(); }
  });
  // Purge stale copies a crash may have left (older than an hour).
  exec("find", [DIR(), "-type", "f", "-name", "p-*", "-mmin", "+60", "-delete"]).catch(() => null);
}

function header(self, t) {
  const pv = self.pv;
  const chip = (id, label, onClick) => div().id(id).flex_none().px(8).py(3).text_size(11).cursor_pointer().rounded(0)
    .text_color(t.muted).hover(s => s.bg(t.foreground + "14")).on_click(onClick).child(label);
  return h_flex().flex_none().h(34).px(10).gap(8).items_center().border_b(1).border_color(t.border)
    .child(div().id("files-pv-back").flex_none().w(20).cursor_pointer().text_color(t.muted).on_click((_e, cx) => closePreview(self, cx)).child("←"))
    .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(pv.name))
    .when(pv.kind === "markdown", el => el.child(chip("files-pv-source", pv.source ? "Rendered" : "Source",
      (_e, cx) => { pv.source ??= false; pv.source = !pv.source; if (pv.source && !pv.editor) pv.editor = editorFor(pv.abs, pv.text); cx.notify(); })))
    .when(pv.kind !== "image", el => el.child(chip("files-pv-nvim", "nvim", () => openInNvim(pv.abs, pv.on))));
}

export function previewBody(self, t) {
  const pv = self.pv, note = text => div().p(12).text_size(12).text_color(t.dim).child(text);
  const body = pv.kind === "loading" ? note(pv.on && IMAGES.has(pv.abs.split(".").pop().toLowerCase()) ? `Fetching the image from ${pv.on}…` : "Loading…")
    : pv.kind === "error" ? note(pv.error)
    : pv.kind === "image" ? v_flex().id("files-pv-img").flex_1().min_h(0).overflow_y_scrollbar().p(10).gap(6)
        .child(image(pv.staged).max_w_full())
        .child(div().text_size(11).text_color(t.dim).child(`${(pv.size / 1024).toFixed(pv.size < 10240 ? 1 : 0)} KB`))
    : pv.kind === "markdown" && !pv.source ? v_flex().id("files-pv-md").flex_1().min_h(0).overflow_y_scrollbar().p(12)
        .child(TextView.markdown("files-pv-mdtext", pv.text.length > TEXT_MAX ? pv.text.slice(0, TEXT_MAX) : pv.text).selectable(true))
    : pv.editor ? Editor.new(pv.editor).flex_1().min_h(0) : note("Loading…");
  return v_flex().id("files-preview").flex_1().min_h(0).child(header(self, t)).child(body);
}
