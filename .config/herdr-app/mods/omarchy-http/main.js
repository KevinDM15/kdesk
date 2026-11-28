// HTTP requests, as a tab of the space: the project's .http files on the left (httpfile.js: the REST Client /
// JetBrains format), a request on the right (method, URL, headers, body) with Send and Save, and the response under
// it (status, time, size, formatted body, headers). Requests run with curl on the space's machine (curl.js), so a
// localhost API on an ssh machine works too; {{variables}} come from the file's @name = value lines.
// Opened with `tab.new {name: "HTTP", mod: "omarchy-http"}`: Cmd+Alt+R, or the palette's "HTTP requests".
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, EditorState, Editor } from "gpui-base";
import { exec, run, home, readTextFile, writeTextFile, spaces, panes, focused, settings, theme, checking } from "herdr";
import { fromCurl, fromPostman } from "./importers.js";
import { parseHttp, resolve, writeRequest, appendRequest, removeRequest } from "./httpfile.js";
import { curlArgs, parseResponse, prettyBody } from "./curl.js";
import { headersText, parseHeaders, methodColor, shortSize, fileLabel, METHODS, DANGER, statusColor } from "./ui.js";

const LIST = "git ls-files --cached --others --exclude-standard -- '*.http' 2>/dev/null | head -50";

export default class Http extends View {
  init(_props, cx) {
    if (checking()) return;
    const f = focused();
    this.space = spaces().find(s => s.id === f?.space) ?? spaces().find(s => s.active);
    this.on = this.space?.machine ?? null;
    this.files = []; this.file = null; this.text = ""; this.parsed = { vars: {}, requests: [] };
    this.sel = -1; this.method = "GET"; this.response = null; this.busy = false; this.note = null; this.view = "body";
    this.name = InputState.new({ placeholder: "Name (optional)" });
    this.url = InputState.new({ placeholder: "https://api.example.com/users  or  {{base}}/users" });
    this.url.on("submit", (_e, cx) => this.send(cx));
    this.headers = TextareaState.new({ placeholder: "Content-Type: application/json\nAuthorization: Bearer {{token}}" });
    this.body = this.editor("json", "", false);
    this.importing = null;                          // null, "curl" or "postman"
    this.importPath = InputState.new({ placeholder: "/Users/you/Downloads/My API.postman_collection.json" });
    this.importPath.on("submit", (_e, cx) => { const p = this.importPath.value().trim(); if (p) this.importFile(p.replace(/^~(?=\/)/, home()), cx); });
    this.curl = TextareaState.new({ placeholder: "curl 'https://api.example.com/users' -H 'Accept: application/json'" });
    this.result = null;
    cx.spawn(async cx => { await this.load(cx); });
    // Its pane header says HTTP, not the mod's folder name; the pane shows up a moment after this starts.
    cx.spawn(async cx => {
      for (let i = 0; i < 20; i++) {
        const unnamed = panes().filter(p => p.mod === "omarchy-http" && !p.name);
        for (const pane of unnamed) run("pane.rename", { pane: pane.pane, name: "HTTP" });
        if (unnamed.length) return;
        await cx.sleep(100);
      }
    });
  }

  editor(language, value, readonly) {
    return EditorState.new({ language, value, readonly, font_family: settings().font_family,
      syntax: { keyword: theme().ansi5, string: theme().ansi2, comment: theme().dim, function: theme().ansi4, type: theme().ansi3, number: theme().ansi1, constant: theme().ansi6 } });
  }

  // The project: the git top folder of the space's first terminal, else that folder.
  async load(cx) {
    const pane = panes().find(p => p.space === this.space?.id && p.cwd);
    const cwd = pane?.cwd ?? this.space?.folder;
    if (!cwd) { this.note = "No folder for this space"; return cx.notify(); }
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on: this.on }).catch(() => null);
    this.root = top?.code === 0 ? top.stdout.trim() : cwd;
    const r = await exec("sh", ["-c", LIST], { cwd: this.root, on: this.on }).catch(() => null);
    this.files = (r?.stdout ?? "").split("\n").filter(Boolean).map(rel => `${this.root}/${rel}`);
    await this.open(this.file ?? this.files[0] ?? `${this.root}/requests.http`, cx);
  }

  async open(path, cx) {
    this.file = path;
    this.text = (await readTextFile(path, { on: this.on }).catch(() => null)) ?? "";
    this.parsed = parseHttp(this.text);
    this.pick(this.parsed.requests.length ? Math.min(Math.max(this.sel, 0), this.parsed.requests.length - 1) : -1);
    cx.notify();
  }

  // Puts request `i` (or an empty one) in the editor.
  pick(i) {
    this.sel = i;
    const req = this.parsed.requests[i] ?? { name: "", method: "GET", url: "", headers: [], body: "" };
    this.method = req.method;
    this.name.set_value(req.name); this.url.set_value(req.url); this.headers.set_value(headersText(req.headers));
    this.body.set_value(req.body);
    this.response = null; this.result = null; this.note = null; this.confirming = false;
  }

  current() {
    return { name: this.name.value().trim(), method: this.method, url: this.url.value().trim(),
      headers: parseHeaders(this.headers.value()), body: this.body.value() };
  }

  send(cx) {
    const req = this.current();
    if (!req.url || this.busy) return;
    const vars = this.parsed.vars;
    const ready = { ...req, url: resolve(req.url, vars), body: resolve(req.body, vars), headers: req.headers.map(([k, v]) => [k, resolve(v, vars)]) };
    this.busy = true; this.response = null; cx.notify();
    cx.spawn(async cx => {
      const [cmd, args] = curlArgs(ready);
      const r = await exec(cmd, args, { on: this.on, timeout: 70000 }).catch(e => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
      this.response = parseResponse(r);
      if (this.response.ok) {
        const pretty = prettyBody(this.response.body, this.response.type);
        this.result?.release();
        this.result = this.editor(pretty.language, pretty.text, true);
      }
      this.busy = false; cx.notify();
    });
  }

  // Writes the request into the open .http file: in place when it came from it, else at its end.
  save(cx) {
    const req = this.current();
    if (!req.url) { this.note = "Write a URL first"; return cx.notify(); }
    const old = this.parsed.requests[this.sel];
    const next = old ? writeRequest(this.text, old, req) : appendRequest(this.text, req);
    this.write(next, old ? this.sel : parseHttp(next).requests.length - 1, `Saved in ${fileLabel(this.file, this.root)}`, cx);
  }

  // A pasted curl command becomes a new, unsaved request in the editor.
  importCurl(cx) {
    const req = fromCurl(this.curl.value());
    if (!req) { this.importNote = "That does not look like a curl command with a URL"; return cx.notify(); }
    this.pick(-1);
    this.method = req.method; this.url.set_value(req.url); this.headers.set_value(headersText(req.headers)); this.body.set_value(req.body);
    this.importing = null; this.curl.set_value(""); this.importNote = null;
    this.note = "Imported from curl: Save to keep it";
    cx.notify();
  }

  // Browse…: the system's own file dialog (macOS: osascript, Linux: zenity or kdialog), run on this computer.
  browse(cx) {
    const script = `if command -v osascript >/dev/null 2>&1; then
  osascript -e 'POSIX path of (choose file with prompt "Postman collection (.json)")'
elif command -v zenity >/dev/null 2>&1; then zenity --file-selection --file-filter='*.json'
elif command -v kdialog >/dev/null 2>&1; then kdialog --getopenfilename . '*.json'
else echo "no file dialog here: drop the file or paste its path" >&2; exit 2; fi`;
    this.importNote = null; this.importBusy = "Choose the file in the dialog…"; cx.notify();
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", script], { timeout: 600000 }).catch(e => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
      this.importBusy = null;
      const path = r.stdout.trim();
      if (r.code === 0 && path) return this.importFile(path, cx);
      this.importNote = /cancel/i.test(r.stderr) || (r.code === 1 && !r.stderr.trim()) ? "No file chosen" : (r.stderr.trim().split("\n").pop() || "The file dialog did not open");
      cx.notify();
    });
  }

  // A Postman collection file (on this computer) becomes a new .http file in the project, then opens.
  importFile(path, cx) {
    this.importNote = null; this.importBusy = `Importing ${path.slice(path.lastIndexOf("/") + 1)}…`; cx.notify();
    cx.spawn(async cx => {
      try {
        const json = await readTextFile(path).catch(() => null);
        if (json === null) throw new Error(`Cannot read ${path}`);
        const { name, text, count } = fromPostman(json);
        const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "postman";
        let target = `${this.root}/${slug}.http`;
        for (let n = 2; this.files.includes(target) || (await readTextFile(target, { on: this.on }).catch(() => null)) !== null; n++) target = `${this.root}/${slug}-${n}.http`;
        if (this.on) {
          const r = await exec("sh", ["-c", 'printf %s "$1" > "$2"', "sh", text, target], { on: this.on });
          if (r.code !== 0) throw new Error(r.stderr.trim() || "could not write the file");
        } else await writeTextFile(target, text, null);
        this.files.push(target);
        this.importing = null; this.importBusy = null; this.sel = 0; this.importPath?.set_value("");
        await this.open(target, cx);
        this.note = `Imported ${count} ${count === 1 ? "request" : "requests"} into ${fileLabel(target, this.root)}`;
      } catch (e) { this.importBusy = null; this.importNote = String(e?.message ?? e).split("\n")[0]; }
      cx.notify();
    });
  }

  importView(t) {
    const tab = (id, label) => div().id(`imp-${id}`).px(12).py(6).text_size(12).cursor_pointer()
      .border_b(2).border_color(this.importing === id ? t.accent : t.foreground + "00")
      .text_color(this.importing === id ? t.foreground : t.muted).hover(s => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.importing = id; this.importNote = null; cx.notify(); }).child(label);
    const body = this.importing === "curl"
      ? v_flex().gap(10)
        .child(div().text_size(12).text_color(t.dim).child("Paste a curl command: a browser's Copy as cURL, an example from the docs. It opens as a new request; Save keeps it."))
        .child(Textarea.new(this.curl).h(180).p(8).border_1().border_color(t.border).bg(t.chrome).text_size(12))
        .child(h_flex().gap(8).justify_end()
          .child(this.button("imp-cancel", "Cancel", t, cx => { this.importing = null; this.importNote = null; cx.notify(); }))
          .child(this.button("imp-curl", "Import", t, cx => this.importCurl(cx), true)))
      : v_flex().gap(12)
        .child(div().text_size(12).text_color(t.dim).child("A collection exported from Postman (Collection v2.1). Its requests, folders, variables and Bearer/Basic auth become a new .http file in the project."))
        // Three ways in: drop the file here, browse for it, or paste its path.
        .child(v_flex().id("imp-drop").h(120).items_center().justify_center().gap(6).border_1().border_dashed()
          .border_color(t.accent).bg(t.accent + "0d")
          .on_drop((e, cx) => { const p = (e.paths ?? [])[0]; if (p) this.importFile(p, cx); })
          .child(div().text_size(13).text_color(t.foreground).child("Drop the .json file here"))
          .child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim)
            .child("or").child(div().id("imp-browse").px(8).py(3).cursor_pointer().border_1().border_color(t.border)
              .text_color(t.foreground).hover(s => s.bg(t.foreground + "14")).on_click((_e, cx) => this.browse(cx)).child("Browse…"))))
        .child(h_flex().gap(8).items_center()
          .child(Input.new(this.importPath).flex_1().min_w(0).h(30).px(8).items_center().border_1().border_color(t.border).bg(t.chrome).text_size(12))
          .child(this.button("imp-path", "Import", t, cx => { const p = this.importPath.value().trim(); if (p) this.importFile(p.replace(/^~(?=\/)/, home()), cx); }, true)))
        .child(h_flex().justify_end()
          .child(this.button("imp-cancel", "Cancel", t, cx => { this.importing = null; this.importNote = null; cx.notify(); })));
    return v_flex().flex_1().min_w(0).h_full()
      .child(h_flex().h(44).px(12).gap(4).items_end().border_b(1).border_color(t.border)
        .child(div().pb(8).pr(12).text_size(13).font_semibold().text_color(t.foreground).child("Import"))
        .child(tab("curl", "cURL")).child(tab("postman", "Postman collection")))
      .child(v_flex().p(16).gap(10).max_w(720).child(body)
        .when(Boolean(this.importBusy), el => el.child(div().text_size(12).text_color(t.dim).child(this.importBusy)))
        .when(Boolean(this.importNote), el => el.child(div().text_size(12).text_color(DANGER).child(this.importNote))));
  }

  // Deletes the selected request from its file, after a second click on "Delete it".
  remove(cx) {
    const old = this.parsed.requests[this.sel];
    this.confirming = false;
    if (!old) return cx.notify();
    const next = removeRequest(this.text, old);
    this.write(next, -1, `Deleted from ${fileLabel(this.file, this.root)}`, cx);
  }

  // Writes the .http file (here, or on the space's machine), then shows request `at` (-1: an empty one).
  write(next, at, done, cx) {
    cx.spawn(async cx => {
      try {
        if (this.on) {
          const r = await exec("sh", ["-c", 'printf %s "$1" > "$2"', "sh", next, this.file], { on: this.on });
          if (r.code !== 0) throw new Error(r.stderr.trim() || "could not write the file");
        } else await writeTextFile(this.file, next, this.text || null);
        if (!this.files.includes(this.file)) this.files.push(this.file);
        this.text = next; this.parsed = parseHttp(next);
        if (at < 0) this.pick(-1); else this.sel = at;
        this.note = done;
      } catch (e) { this.note = `Not saved: ${String(e?.message ?? e).split("\n")[0]}`; }
      cx.notify();
    });
  }

  // A secondary action: icon and label, quiet until hovered.
  tool(id, icon, label, t, onClick, danger) {
    return h_flex().id(id).h(26).px(9).gap(6).items_center().flex_none().cursor_pointer().text_size(12)
      .text_color(t.muted).hover(s => s.bg(danger ? DANGER + "1a" : t.foreground + "12").text_color(danger ? DANGER : t.foreground))
      .on_click((_e, cx) => onClick(cx))
      .child(svg(`mods/omarchy-http/icons/${icon}.svg`).size(13)).child(label);
  }

  // The editor differs from the saved request (nothing to compare for a new one).
  dirty() {
    const saved = this.parsed.requests[this.sel];
    if (!saved) return false;
    const now = this.current();
    return now.name !== saved.name || now.method !== saved.method || now.url !== saved.url || now.body !== saved.body
      || JSON.stringify(now.headers) !== JSON.stringify(saved.headers);
  }

  duplicate(cx) {
    const copy = this.current();
    this.pick(-1);
    this.method = copy.method; this.name.set_value(copy.name ? `${copy.name} copy` : ""); this.url.set_value(copy.url);
    this.headers.set_value(headersText(copy.headers)); this.body.set_value(copy.body);
    this.note = "A copy: Save to keep it";
    cx.notify();
  }

  button(id, label, t, onClick, primary, danger) {
    return div().id(id).h(30).px(12).flex().flex_none().items_center().text_size(12).cursor_pointer().border_1()
      .border_color(danger ? DANGER : primary ? t.accent : t.border).bg(danger ? DANGER + "22" : primary ? t.accent + "22" : t.foreground + "00")
      .text_color(danger ? DANGER : t.foreground)
      .hover(s => s.bg(t.foreground + "14")).on_click((_e, cx) => onClick(cx)).child(label);
  }

  sidebar(t) {
    const row = (req, i) => h_flex().id(`req-${i}`).h(30).pl(10).pr(6).gap(8).items_center().cursor_pointer()
      .border_l(2).border_color(i === this.sel ? t.accent : t.foreground + "00")
      .bg(i === this.sel ? t.foreground + "12" : t.foreground + "00").hover(s => s.bg(t.foreground + "0c"))
      .on_hover((hovered, cx) => { this.hovered = hovered ? i : this.hovered === i ? null : this.hovered; cx.notify(); })
      .on_click((_e, cx) => { this.pick(i); cx.notify(); })
      .child(div().w(46).flex_none().text_size(10).font_semibold().text_color(methodColor(req.method, t)).child(req.method))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(i === this.sel ? t.foreground : t.muted).child(req.name || req.url))
      .when(this.hovered === i || i === this.sel, el => el.child(div().id(`req-del-${i}`).size(22).flex().flex_none().items_center().justify_center()
        .text_color(t.dim).hover(s => s.text_color(DANGER).bg(DANGER + "1a"))
        .on_click((_e, cx) => { cx.stop_propagation(); if (i !== this.sel) this.pick(i); this.confirming = true; cx.notify(); })
        .child(svg("mods/omarchy-http/icons/trash.svg").size(13))));
    return v_flex().w(250).flex_none().h_full().border_r(1).border_color(t.border).bg(t.chrome)
      .child(h_flex().h(40).px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("HTTP"))
        .child(div().id("import").px(7).py(2).text_size(11).cursor_pointer().border_1().border_color(t.border).text_color(t.muted)
          .hover(s => s.text_color(t.foreground).bg(t.foreground + "12"))
          .on_click((_e, cx) => { this.importing = this.importing ? null : "curl"; this.importNote = null; cx.notify(); }).child("Import"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(11).text_color(t.dim).child(this.file ? fileLabel(this.file, this.root) : "")))
      .when(this.files.length > 1, el => el.child(h_flex().flex_wrap().gap(4).p(6).border_b(1).border_color(t.border)
        .children(this.files.map((f, i) => div().id(`file-${i}`).px(6).py(2).text_size(11).cursor_pointer()
          .text_color(f === this.file ? t.accent : t.muted).hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.sel = 0; cx.spawn(async cx => this.open(f, cx)); }).child(fileLabel(f, this.root))))))
      .child(v_flex().id("req-list").flex_1().min_h(0).overflow_y_scrollbar().py(4)
        .children(this.parsed.requests.map(row))
        .when(!this.parsed.requests.length, el => el.child(div().p(12).text_size(12).text_color(t.dim)
          .child(this.note ?? "No requests yet. Write one and Save: it goes to requests.http in the project."))))
      .child(div().id("req-new").h(32).px(12).flex().items_center().border_t(1).border_color(t.border).text_size(12).text_color(t.accent)
        .cursor_pointer().hover(s => s.bg(t.foreground + "10")).on_click((_e, cx) => { this.pick(-1); this.url.focus(); cx.notify(); })
        .child("+ New request"));
  }

  responseView(t) {
    const r = this.response;
    if (this.busy) return div().p(14).text_size(12).text_color(t.dim).child("Waiting for the answer…");
    if (!r) return div().p(14).text_size(12).text_color(t.dim).child("Send the request to see the answer here. Enter in the URL sends it too.");
    if (!r.ok) return div().p(14).text_size(12).text_color(DANGER).child(r.error);
    const color = statusColor(r.status);
    const tab = (id, label) => div().id(`rv-${id}`).px(8).py(3).text_size(12).cursor_pointer()
      .bg(this.view === id ? t.foreground + "14" : t.foreground + "00").text_color(this.view === id ? t.foreground : t.muted)
      .on_click((_e, cx) => { this.view = id; cx.notify(); }).child(label);
    return v_flex().flex_1().min_h(0)
      .child(h_flex().h(36).px(12).gap(12).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(13).font_semibold().text_color(color).child(`${r.status} ${r.reason}`.trim()))
        .child(div().text_size(12).text_color(t.dim).child(`${r.ms} ms`))
        .child(div().text_size(12).text_color(t.dim).child(shortSize(r.size)))
        .child(div().flex_1())
        .child(tab("body", "Body")).child(tab("headers", `Headers ${r.headers.length}`)))
      .child(this.view === "body"
        ? (this.result ? Editor.new(this.result).flex_1().min_h(0) : div())
        : v_flex().id("rv-headers").flex_1().min_h(0).overflow_y_scrollbar().p(10).gap(2)
          .children(r.headers.map(([k, v], i) => h_flex().id(`h-${i}`).gap(8).text_size(12)
            .child(div().flex_none().text_color(t.accent).child(`${k}:`)).child(div().text_color(t.foreground).child(v)))));
  }

  // The method dropdown: every method in its colour, the current one marked.
  methodMenu(t) {
    return div().absolute().top(0).left(0).size_full()
      .child(div().id("methods-away").absolute().top(0).left(0).size_full()
        .on_mouse_down("left", (_e, cx) => { this.methods = false; cx.notify(); }))
      .child(v_flex().id("methods").absolute().top(46).left(260).w(150).py(4).bg(t.chrome).border_1().border_color(t.border)
        .children(METHODS.map(m => h_flex().id(`m-${m}`).h(28).px(10).gap(8).items_center().cursor_pointer()
          .bg(m === this.method ? t.foreground + "12" : t.foreground + "00").hover(s => s.bg(t.foreground + "1a"))
          .on_click((_e, cx) => { this.method = m; this.methods = false; cx.notify(); })
          .child(div().w(10).text_size(10).text_color(t.accent).child(m === this.method ? "●" : ""))
          .child(div().text_size(12).font_semibold().text_color(methodColor(m, t)).child(m)))));
  }

  render() {
    const t = theme();
    if (checking() || !this.name) return div();
    return h_flex().relative().size_full().bg(t.background).text_color(t.foreground)
      .child(this.sidebar(t))
      .when(Boolean(this.importing), el => el.child(this.importView(t)))
      .when(!this.importing, el => el.child(v_flex().flex_1().min_w(0).h_full()
        .child(h_flex().p(10).gap(8).items_center().border_b(1).border_color(t.border)
          // The method (click: the next one) and the URL as one field, then the one primary action.
          .child(h_flex().flex_1().min_w(0).h(32).items_center().border_1().border_color(t.accent).bg(t.chrome)
            .child(div().id("method").w(78).h_full().flex().flex_none().items_center().justify_center().gap(4).cursor_pointer()
              .border_r(1).border_color(t.border).bg(methodColor(this.method, t) + "1a").text_size(12).font_semibold()
              .text_color(methodColor(this.method, t)).hover(s => s.bg(methodColor(this.method, t) + "30"))
              .on_click((_e, cx) => { this.methods = !this.methods; cx.notify(); })
              .child(this.method).child(div().text_size(9).text_color(t.dim).child(this.methods ? "▴" : "▾")))
            .child(Input.new(this.url).flex_1().min_w(0).h_full().px(10).items_center().text_size(13)))
          .child(h_flex().id("send").h(32).px(16).gap(7).flex_none().items_center().cursor_pointer().bg(t.accent)
            .text_color(t.background).text_size(12).font_semibold().hover(s => s.bg(t.accent + "d0"))
            .on_click((_e, cx) => this.send(cx))
            .child(svg("mods/omarchy-http/icons/send.svg").size(12)).child(this.busy ? "Sending…" : "Send")))
        // The request's name and what can be done with it; a delete asks in place first.
        .child(this.confirming && this.sel >= 0
          ? h_flex().h(40).px(12).gap(10).items_center().border_b(1).border_color(t.border).bg(DANGER + "14")
            .child(svg("mods/omarchy-http/icons/trash.svg").size(14).text_color(DANGER))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground)
              .child(`Delete “${this.parsed.requests[this.sel]?.name || this.parsed.requests[this.sel]?.url || "this request"}” from ${fileLabel(this.file, this.root)}?`))
            .child(this.button("delete-no", "Cancel", t, cx => { this.confirming = false; cx.notify(); }))
            .child(this.button("delete-yes", "Delete", t, cx => this.remove(cx), false, true))
          : h_flex().h(40).px(10).gap(8).items_center().border_b(1).border_color(t.border)
            .child(Input.new(this.name).w(240).h(26).px(8).items_center().border_1().border_color(t.border).bg(t.chrome).text_size(12))
            .when(this.dirty(), el => el.child(h_flex().gap(5).items_center().text_size(11).text_color("#fca130")
              .child(div().size(6).bg("#fca130")).child("Unsaved changes")))
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(this.note?.startsWith("Not") ? DANGER : t.dim).child(this.note ?? ""))
            .child(h_flex().gap(2).items_center().flex_none()
              .child(this.tool("save", "save", this.sel >= 0 ? "Save" : "Save to file", t, cx => this.save(cx)))
              .when(this.sel >= 0, el => el
                .child(this.tool("duplicate", "copy", "Duplicate", t, cx => this.duplicate(cx)))
                .child(div().w(1).h(16).mx(2).bg(t.border))
                .child(this.tool("delete", "trash", "Delete", t, cx => { this.confirming = true; cx.notify(); }, true)))))
        .child(h_flex().h(190).flex_none().items_start().border_b(1).border_color(t.border)
          .child(v_flex().w(320).flex_none().h_full().border_r(1).border_color(t.border)
            .child(div().px(10).pt(6).text_size(11).text_color(t.dim).child("Headers, one per line"))
            .child(Textarea.new(this.headers).flex_1().min_h(0).p(8).text_size(12)))
          .child(v_flex().flex_1().min_w(0).h_full()
            .child(div().px(10).pt(6).text_size(11).text_color(t.dim).child("Body"))
            .child(Editor.new(this.body).flex_1().min_h(0))))
        .child(this.responseView(t))))
      .when(Boolean(this.methods), el => el.child(this.methodMenu(t)));
  }
}
