// Databases, as a tab of the space, like DBeaver: this space's connections on the left (another space never sees
// them), their tables, an SQL editor and the result as a table. Every query is one short usql run (connect.js), so
// nothing stays running; a connection over ssh opens one tunnel while this tab lives and closes it when it goes.
// Passwords live in the Keychain only. Opened with the tab bar's DB button or the palette ("Database").
import { View, div, svg, uniform_list } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, EditorState, Editor, ScrollHandle, Scrollbar } from "gpui-base";
import { exec, run, home, appHome, props, shared, setShared, readTextFile, writeTextFile, spaces, panes, focused, settings, theme, checking } from "herdr";
import { ENGINES, dsn, tunnelEnsure, tunnelEnd, queryScript, keychainArgs, keychainAddLine, secretToolContent, KEYCHAIN_STORE, PRIVATE_DIR, keychainCopy, runPlan } from "./connect.js";
import { spaceKey, upsert, removeConn, validate, newId, cloneConn, colorOf, CONN_COLORS, ENGINE_COLORS } from "./store.js";
import { scriptFile, scriptsDir, listScriptsArgs, sqlToRun } from "./scripts.js";
import { productionGuard } from "./readonly.js";
import { tablesSql, previewSql } from "./schema.js";
import { parseResult } from "./result.js";
import { editableTarget, pkSql, changeStatements, checkSql, touchedRows, editBlocker } from "./edit.js";
import { exportAs, FORMATS, EXTENSIONS } from "./export.js";

const DANGER = "#f93e3e";
const COLORS = ENGINE_COLORS;
// A connection's mark: its engine's icon, in the connection's own color.
const connIcon = (c, size = 14) => svg(`mods/omarchy-db/icons/${c.engine}.svg`).size(size).flex_none().text_color(colorOf(c));
// A connection's mark: its engine icon on a tile of its color.
const connTile = (c, size = 28) => div().size(size).flex_none().rounded(Math.round(size * 0.28)).flex().items_center().justify_center()
  .bg(colorOf(c)).child(svg(`mods/omarchy-db/icons/${c.engine}.svg`).size(Math.round(size * 0.55)).text_color("#ffffff"));
// A key hint, like ⌘↵.
const kbd = (text, color) => div().px(5).h(16).flex().flex_none().items_center().rounded(4).text_size(10).text_color(color).bg("#00000022").child(text);
// A small round mark (production, unsaved).
const dot = color => div().size(7).flex_none().rounded(4).bg(color);
// Where a connection points, for its second line.
const connWhere = c => (c.engine === "sqlite" ? (c.file ?? "").split("/").pop() || "SQLite file"
  : `${c.host || "localhost"}${c.database ? ` / ${c.database}` : ""}`) + (c.ssh ? ", via ssh" : "");
const PROD_TEXT = "#f7a1b0";
const ROW = 30, COL = 170;
const CONN_HEAD = 58, CONN_ROW = 46, CONN_BOX = 6 * CONN_ROW;
const EDITOR_MIN = 80, RESULTS_MIN = 120, CHROME_H = 150;   // CHROME_H: header, script bar, split and padding around the cards
     // px the SQL editor and the results always keep   // a connection row (30 + its divider); the list box shows 7, then scrolls
const FIELDS = ["name", "host", "port", "user", "password", "database", "file", "ssh"];

export default class Db extends View {
  init(_props, cx) {
    if (checking()) return;
    // The space this tab belongs to: the tab bar's button says so in props; from the palette, the focused one.
    const f = focused(), own = props()?.space;
    this.space = spaces().find(s => s.id === own) ?? spaces().find(s => s.id === f?.space) ?? spaces().find(s => s.active);
    this.used = new Set();                   // connections this tab reached through a tunnel (ended with the tab)
    this.tableFilter = InputState.new({ placeholder: "Filter tables" });
    this.tableFilter.on("change", (_e, cx) => cx.notify());
    this.multiSchema = false; this.tablesHeight = 200;
    this.sel = null; this.tables = []; this.result = null; this.busy = false; this.error = null; this.form = null;
    this.sort = null; this.gridHeight = 300;
    // Editing: what the result came from, its key, and the changes not applied yet.
    this.editable = null; this.readOnly = null; this.pending = { edits: {}, deletes: [], inserts: [] };
    this.selRow = null; this.review = null; this.applyNote = null; this.exporting = false;
    this.fields = [];                        // the selected row's inputs, one per column (the row editor)
    this.modal = null;                       // { tone: busy|ok|error|confirm, title, body, actions: [{ label, kind, run }] }
    this.modalHandle = cx.focus_handle(); this.gridHandle = cx.focus_handle();
    this.modalInput = InputState.new({ placeholder: "" });
    this.modalInput.on("submit", (_e, cx) => this.modal?.actions.find(a => a.kind !== "plain")?.run(cx));
    // The open script: its file name (null: not saved yet) and the text it had when opened or saved.
    this.script = { name: null, text: "" }; this.scripts = []; this.scriptsOpen = false;
    this.connMenuId = null; this.connScroll = ScrollHandle.new();   // the connection whose ⋯ menu is open
    // The SQL editor's height: dragged on the line under it, remembered on this computer.
    this.editorHeight = 240; this.split = null; this.mainHeight = 0;
    try { const h = Number(localStorage.getItem("omarchy-db.editor-height")); if (h >= EDITOR_MIN) this.editorHeight = h; } catch {}
    this.sql = EditorState.new({ language: "sql", value: "", font_family: settings().font_family,
      syntax: { keyword: theme().ansi5, string: theme().ansi2, comment: theme().dim, function: theme().ansi4, type: theme().ansi3, number: theme().ansi1, constant: theme().ansi6 } });
    this.inputs = Object.fromEntries(FIELDS.map(k => [k, InputState.new({ placeholder: "" })]));
    this.inputs.password.set_masked(true);
    // As deep as the editor's own Enter binding (its "Input" context inside our box), so ours wins; the box alone as a fallback.
    cx.bind_keys(["OmarchyDbSql > Input", "OmarchyDbSql"].flatMap(context => [
      { keystroke: "cmd-enter", action: "omarchy-db.run", context },
      { keystroke: "cmd-s", action: "omarchy-db.save", context },
    ]));
    // Its pane header says DB, not the folder name; the pane shows up a moment after this starts.
    cx.spawn(async cx => {
      for (let i = 0; i < 20; i++) {
        const unnamed = panes().filter(p => p.mod === "omarchy-db" && !p.name);
        for (const pane of unnamed) run("pane.rename", { pane: pane.pane, name: "DB" });
        if (unnamed.length) return;
        await cx.sleep(100);
      }
    });
    const first = this.conns()[0];
    if (first) this.choose(first.id, cx);
  }

  // The tab's tunnels end with it (another tab still using one opens it again on its next query).
  async close() {
    for (const id of this.used) {
      const c = this.conns().find(x => x.id === id);
      if (c) await exec(...tunnelEnd(c), { timeout: 5000 }).catch(() => null);
    }
  }

  conns() { return shared(spaceKey(this.space)) ?? []; }
  conn() { return this.conns().find(c => c.id === this.sel) ?? null; }

  // ---- running SQL ----

  // The connection's one shared tunnel (checked alive before every query); 0 when it goes direct.
  async tunnel(c) {
    if (!c.ssh) return 0;
    const r = await exec(...tunnelEnsure(c), { timeout: 30000 }).catch(e => ({ code: 1, stderr: String(e?.message ?? e) }));
    if (r.code !== 0) throw new Error(`ssh ${c.ssh}: ${(r.stderr || "failed").trim().split("\n").pop()}`);
    this.used.add(c.id);
    return Number(r.stdout.trim());
  }

  // Every query of the panel goes through here: on a production connection only reads run (readonly.js).
  async query(c, sql, single = false) {
    const stop = productionGuard(c, sql, single);
    if (stop) throw new Error(stop);
    const port = await this.tunnel(c);
    const url = dsn(c, c.hasPassword ? "__PW__" : "", port, Boolean(c.production));
    const started = Date.now();
    const r = await exec(...queryScript({ id: c.id, url, sql, ...runPlan(c, single) }), { timeout: 300000 }).catch(e => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
    if (r.code !== 0) throw new Error((r.stderr || r.stdout || "The query failed").trim().replace(/^error: /, "").split("\n").slice(-3).join("\n"));
    return { ...parseResult(r.stdout), ms: Date.now() - started };
  }

  runSql(sql, cx) {
    const c = this.conn();
    if (!c || this.busy || !sql.trim()) return;
    this.busy = true; this.error = null; this.sort = null; this.review = null; this.applyNote = null; cx.notify();
    this.resetPending();
    cx.spawn(async cx => {
      try {
        this.result = await this.query(c, sql);
        this.lastSql = sql;
        await this.detectEditable(c, sql);
      } catch (e) { this.result = null; this.error = String(e?.message ?? e); }
      this.busy = false; this.reveal = true; cx.notify();
      cx.timer.after(16, (cx) => { this.reveal = false; cx.notify(); });
    });
  }

  resetPending() { this.pending = { edits: {}, deletes: [], inserts: [] }; this.selRow = null; this.fields = []; }

  pendingCount() {
    const p = this.pending;
    return Object.values(p.edits).reduce((n, row) => n + Object.keys(row).length, 0) + p.deletes.length + p.inserts.length;
  }

  // A result is editable when it reads one table as it is and carries that table's whole primary key.
  async detectEditable(c, sql) {
    this.editable = null; this.readOnly = null;
    const target = editableTarget(sql), r = this.result;
    if (!r?.columns?.length) return;
    if (c.production) { this.readOnly = "Read-only: production. Only DEV connections can change data"; return; }
    if (!target) { this.readOnly = "Read-only: the query is not a plain SELECT from one table"; return; }
    const pk = (await this.query(c, pkSql(c.engine, target.schema, target.table)).catch(() => ({ rows: [] }))).rows.map(row => String(row[0]));
    if (!pk.length) { this.readOnly = `Read-only: ${target.table} has no primary key`; return; }
    const missing = pk.filter(k => !r.columns.includes(k));
    if (missing.length) { this.readOnly = `Read-only: add the key column${missing.length > 1 ? "s" : ""} ${missing.join(", ")} to the SELECT to edit`; return; }
    const blocked = editBlocker({ pk, columns: r.columns, rows: r.rows });
    if (blocked) { this.readOnly = blocked; return; }
    this.editable = { target, pk };
  }

  // ---- editing cells ----

  shownValue(r, j) {
    const rows = this.result.rows;
    if (r >= rows.length) return this.pending.inserts[r - rows.length]?.[j] ?? null;
    const e = this.pending.edits[r];
    return e && j in e ? e[j] : rows[r][j];
  }

  // A click on a row (virtual lists report only the row): its values go into the row editor's inputs.
  selectRow(r, cx) {
    this.selRow = r; this.gridHandle.focus();
    for (const f of this.fields) f.release();
    this.fields = [];
    if (this.editable && !this.pending.deletes.includes(r)) {
      this.fields = this.result.columns.map((_, j) => {
        const v = this.shownValue(r, j), state = InputState.new({ placeholder: "NULL" });
        state.set_value(v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
        state.on("change", (_e, cx) => {
          const v = state.value();
          if (v === "" && this.pending.edits[r]?.[j] === null) return;   // the NULL button just cleared it
          this.setValue(r, j, v, cx);
        });
        return state;
      });
    }
    cx.notify();
  }

  // A value typed in the row editor (null: the NULL button). Typing the original value back drops the change.
  setValue(r, j, value, cx) {
    const rows = this.result.rows;
    if (r >= rows.length) { const ins = this.pending.inserts[r - rows.length]; if (ins) ins[j] = value; return cx.notify(); }
    const orig = rows[r][j], same = value === null ? orig === null : orig !== null && String(orig) === value;
    if (same) { if (this.pending.edits[r]) { delete this.pending.edits[r][j]; if (!Object.keys(this.pending.edits[r]).length) delete this.pending.edits[r]; } }
    else (this.pending.edits[r] ??= {})[j] = value;
    cx.notify();
  }

  // The panel's own modal (drawn over the panel, Esc/Enter work in it).
  showModal(modal, cx) { this.modal = modal; this.modalHandle.focus(); cx.notify(); }
  closeModal(cx) { this.modal = null; this.gridHandle.focus(); cx.notify(); }

  // Esc while editing: closes the row editor; with changes not saved yet it asks first.
  escape(cx) {
    if (this.selRow === null || this.selRow === undefined) {
      if (!this.pendingCount()) return false;
    }
    const n = this.pendingCount();
    if (!n) { this.closeEditor(cx); return true; }
    this.showModal({ tone: "confirm", title: `Discard ${n} unsaved ${n === 1 ? "change" : "changes"}?`,
      body: "The edited cells, deleted rows and new rows go back to how the query read them. Nothing was written to the database.",
      actions: [
        { label: "Keep editing", kind: "plain", run: cx => this.closeModal(cx) },
        { label: "Discard", kind: "danger", run: cx => { this.resetPending(); this.closeModal(cx); } },
      ] }, cx);
    return true;
  }

  closeEditor(cx) {
    for (const f of this.fields) f.release();
    this.fields = []; this.selRow = null; this.gridHandle.focus(); cx.notify();
  }

  addRow(cx) {
    this.pending.inserts.push({});
    this.selectRow(this.result.rows.length + this.pending.inserts.length - 1, cx);
  }

  deleteRow(cx) {
    const r = this.selRow, rows = this.result.rows;
    if (r === null || r === undefined) return;
    if (r >= rows.length) this.pending.inserts.splice(r - rows.length, 1);
    else if (!this.pending.deletes.includes(r)) { this.pending.deletes.push(r); delete this.pending.edits[r]; }
    this.selRow = null; this.fields = []; cx.notify();
  }

  // The SQL that Save would run, shown first; production asks once more.
  startReview(cx) {
    const c = this.conn(), r = this.result;
    const s = { engine: c.engine, target: this.editable.target, pk: this.editable.pk, columns: r.columns, rows: r.rows, ...this.pending };
    this.review = { spec: s, statements: changeStatements(s), check: checkSql(s), confirmed: false };
    this.applyNote = null; cx.notify();
  }

  apply(cx) {
    const c = this.conn(), rv = this.review;
    if (!rv || this.busy) return;
    if (c.production && !rv.confirmed) { rv.confirmed = true; return cx.notify(); }
    this.busy = true; this.applyNote = null; cx.notify();
    cx.spawn(async cx => {
      try {
        if (rv.check) {
          const counts = (await this.query(c, rv.check)).rows[0] ?? [];
          const rows = touchedRows(rv.spec);
          if (counts.length !== rows.length) throw new Error("Nothing was changed: the rows could not be counted first. Run the query again.");
          const bad = counts.map((n, i) => [Number(n), rows[i]]).filter(([n]) => n !== 1);
          if (bad.length) throw new Error(`Nothing was changed: row ${bad[0][1] + 1} ${bad[0][0] === 0 ? "is no longer there" : "matches more than one row"}. Run the query again.`);
        }
        await this.query(c, rv.statements.join(";\n"), true);
        const n = rv.statements.length;
        this.review = null; this.busy = false;
        this.runSql(this.lastSql, cx);
        this.applyNote = `Saved ${n} ${n === 1 ? "change" : "changes"} in one transaction`;
        return;
      } catch (e) { this.applyNote = String(e?.message ?? e); }
      this.busy = false; cx.notify();
    });
  }

  // ---- export ----

  exportTo(format, how, cx) {
    const r = this.result, c = this.conn();
    const text = exportAs(format, { columns: r.columns, rows: r.rows, table: this.editable?.target.table ?? "result", engine: c?.engine ?? "postgres" });
    this.exporting = false;
    if (how === "copy") { cx.write_to_clipboard(text); this.applyNote = `Copied as ${FORMATS[format]}`; return cx.notify(); }
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    const path = `${home()}/Downloads/${(this.editable?.target.table ?? "result").replace(/[^\w.-]+/g, "_")}-${stamp}.${EXTENSIONS[format]}`;
    cx.spawn(async cx => {
      try { await writeTextFile(path, text, null); this.applyNote = `Saved to ${path.replace(home(), "~")}`; }
      catch (e) { this.applyNote = `Not saved: ${String(e?.message ?? e)}`; }
      cx.notify();
    });
    cx.notify();
  }

  choose(id, cx) {
    this.sel = id; this.tables = []; this.result = null; this.error = null; this.form = null; this.tableFilter.set_value("");
    const c = this.conn();
    if (!c) return cx.notify();
    this.script = { name: null, text: "" }; this.sql.set_value(""); this.scriptsOpen = false;
    this.loadScripts(cx);
    cx.notify();
    cx.spawn(async cx => {
      try {
        this.tables = (await this.query(c, tablesSql(c.engine))).rows ?? [];
        this.multiSchema = new Set(this.tables.map(r => r[0])).size > 1;
      }
      catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  // ---- the connection form ----

  openForm(c, cx) {
    const base = c ?? { engine: "postgres", ssh: this.space?.machine ?? "" };
    this.form = { id: c?.id ?? null, engine: base.engine, production: Boolean(base.production), note: null, hasPassword: Boolean(c?.hasPassword), color: c?.color ?? null };
    for (const k of FIELDS) this.inputs[k].set_value(k === "password" ? "" : String(base[k] ?? (k === "port" && !c ? ENGINES[base.engine].port || "" : "")));
    this.inputs.password.set_masked(true);
    cx.notify();
  }

  formConn() {
    const v = k => this.inputs[k].value().trim();
    const c = { id: this.form.id ?? newId(), name: v("name"), engine: this.form.engine, production: this.form.production, ...(this.form.color ? { color: this.form.color } : {}) };
    if (c.engine === "sqlite") c.file = v("file");
    else Object.assign(c, { host: v("host"), port: v("port") ? Number(v("port")) : ENGINES[c.engine].port, user: v("user"), database: v("database"), ssh: v("ssh") });
    return c;
  }

  // The typed password goes to the Keychain through a private file, never a command line.
  async storePassword(id, password) {
    const dir = (await exec("sh", ["-c", PRIVATE_DIR]))?.stdout?.trim();
    if (!dir) throw new Error("Could not make a private folder");
    const mac = (await exec("sh", ["-c", "command -v security"]).catch(() => null))?.code === 0;
    await writeTextFile(`${dir}/cmd`, mac ? keychainAddLine(id, password) : secretToolContent(password), null);
    const r = await exec("sh", ["-c", KEYCHAIN_STORE, "sh", dir, id]);
    if (r.code !== 0) throw new Error((r.stderr || "Could not save the password").trim());
  }

  saveForm(cx, test) {
    const c = this.formConn(), problem = validate(c), password = this.inputs.password.value();
    if (problem) {
      if (test) return this.showModal({ tone: "error", title: "Cannot test yet", body: problem, actions: [{ label: "OK", kind: "primary", run: cx => this.closeModal(cx) }] }, cx);
      this.form.note = problem; return cx.notify();
    }
    if (test) this.showModal({ tone: "busy", title: "Testing the connection…", body: c.ssh ? `Through an ssh tunnel via ${c.ssh}.` : `${c.host || c.file}`, actions: [] }, cx);
    else { this.form.note = "Saving…"; cx.notify(); }
    cx.spawn(async cx => {
      try {
        if (password) { await this.storePassword(c.id, password); this.form.hasPassword = true; this.inputs.password.set_value(""); }
        c.hasPassword = this.form.hasPassword;
        if (test) {
          const t0 = Date.now();
          await this.query(c, c.engine === "oracle" ? "SELECT 1 AS ok FROM DUAL" : "SELECT 1 AS ok");
          this.form.id = c.id; this.form.note = null;
          this.showModal({ tone: "ok", title: "Connected", body: `${c.name || c.host} answered in ${Date.now() - t0} ms${c.ssh ? `, through ${c.ssh}` : ""}.`,
            actions: [{ label: "OK", kind: "primary", run: cx => this.closeModal(cx) }] }, cx);
          return;
        } else {
          setShared(spaceKey(this.space), upsert(this.conns(), c));
          this.choose(c.id, cx);
          return;
        }
      } catch (e) {
        const msg = String(e?.message ?? e);
        if (test) {
          this.showModal({ tone: "error", title: "Could not connect", body: msg, actions: [{ label: "OK", kind: "primary", run: cx => this.closeModal(cx) }] }, cx);
          return;
        }
        this.form.note = msg;
      }
      cx.notify();
    });
  }

  // The modal over the panel: a dimmed backdrop and a card. Esc closes it (or keeps editing), Enter runs the main action.
  modalView(t) {
    const m = this.modal;
    const color = { ok: "#49cc90", error: DANGER, confirm: "#fca130", busy: t.accent }[m.tone];
    const icon = m.icon ?? { ok: "✓", error: "✕", confirm: "!", busy: "…" }[m.tone];
    const main = m.actions.find(a => a.kind === "primary" || a.kind === "danger") ?? m.actions[0];
    const cancel = m.actions.find(a => a.kind === "plain") ?? (m.actions.length === 1 ? m.actions[0] : null);
    const btn = (a, i) => h_flex().id(`modal-a${i}`).h(30).px(14).items_center().rounded(8).cursor_pointer().text_size(12).font_semibold().border_1()
      .border_color(a.kind === "danger" || a.kind === "dangerLine" ? DANGER : a.kind === "primary" ? color : t.border)
      .bg(a.kind === "danger" ? DANGER : a.kind === "primary" ? color + "26" : t.foreground + "00")
      .text_color(a.kind === "danger" ? t.background : a.kind === "dangerLine" ? DANGER : t.foreground).hover(s => s.bg(t.foreground + "18"))
      .on_click((_e, cx) => a.run(cx)).child(a.label);
    return div().id("modal-backdrop").absolute().top(0).left(0).size_full().bg("#00000099").flex().items_center().justify_center()
      .track_focus(this.modalHandle)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && m.tone !== "busy") (cancel ?? { run: cx => this.closeModal(cx) }).run(cx);
        else if (e.key === "enter" && main && !m.input) main.run(cx);   // in a name field, its own submit saves
        else return;
        cx.stop_propagation();
      })
      // A click outside the card is Cancel (or closes a message that has only OK).
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); (cancel ?? { run: cx => this.closeModal(cx) }).run(cx); })
      .child(v_flex().id("modal-card").w(440).max_w(560).p(18).gap(12).bg(t.popover).border_1().border_color(color).rounded(12).shadow_lg()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(h_flex().gap(10).items_center()
          .child(div().size(26).flex_none().rounded(13).flex().items_center().justify_center().bg(color + "26").text_color(color)
            .text_size(14).font_semibold().child(icon))
          .child(div().flex_1().min_w(0).text_size(15).font_semibold().text_color(t.foreground).child(m.title)))
        .when(Boolean(m.body), el => el.child(div().id("modal-body").max_h(220).overflow_y_scrollbar().text_size(12).text_color(t.muted).child(m.body)))
        .when(Boolean(m.input), el => el.child(h_flex().h(32).items_center().rounded(8).border_1().border_color(color).bg(t.background)
          .child(Input.new(this.modalInput).flex_1().min_w(0).h_full().px(8).items_center().text_size(13))
          .child(div().pr(8).text_size(12).text_color(t.dim).child(".sql"))))
        .when(Boolean(m.note), el => el.child(div().text_size(12).text_color(DANGER).child(m.note)))
        .when(m.actions.length > 0, el => el.child(h_flex().gap(8).justify_end().children(m.actions.map(btn)))));
  }

  // ---- saved scripts (private, one folder per connection) ----

  // The selected lines, or the whole editor when nothing is selected.
  editorSql() { return sqlToRun(this.sql.value(), this.sql.selected_range()); }

  dir() { return scriptsDir(appHome(), this.sel); }
  dirty() { return this.sql.value() !== this.script.text; }

  loadScripts(cx) {
    const dir = this.dir();
    cx.spawn(async cx => {
      const r = await exec(...listScriptsArgs(dir)).catch(() => ({ stdout: "" }));
      this.scripts = r.stdout.split("\n").map(x => x.trim()).filter(Boolean);
      cx.notify();
    });
  }

  // Asks first when the open script has changes that are not saved.
  guard(then, cx) {
    if (!this.dirty() || !this.sql.value().trim()) return then(cx);
    this.showModal({ tone: "confirm", title: `Discard the changes to ${this.script.name ?? "this query"}?`,
      body: "They are not saved. Save first to keep them.",
      actions: [
        { label: "Keep editing", kind: "plain", run: cx => this.closeModal(cx) },
        { label: "Discard", kind: "danger", run: cx => { this.closeModal(cx); then(cx); } },
      ] }, cx);
  }

  newScript(cx) { this.guard(cx => { this.script = { name: null, text: "" }; this.sql.set_value(""); this.scriptsOpen = false; cx.notify(); }, cx); }

  openScript(name, cx) {
    this.scriptsOpen = false;
    this.guard(cx => cx.spawn(async cx => {
      const text = await readTextFile(`${this.dir()}/${name}`).catch(() => null);
      if (text === null) this.showModal({ tone: "error", title: `Could not open ${name}`, body: "The file is gone or cannot be read.", actions: [{ label: "OK", kind: "primary", run: cx => this.closeModal(cx) }] }, cx);
      else { this.sql.set_value(text); this.script = { name, text }; }
      cx.notify();
    }), cx);
  }

  // Save (Cmd+S): to its file; a new script, or Save as, asks for a name first.
  saveScript(cx, as = false) {
    if (!this.sel) return;
    if (this.script.name && !as) return this.writeScript(this.script.name, cx);
    this.modalInput.set_value(this.script.name ? this.script.name.replace(/\.sql$/, "") : "");
    this.showModal({ tone: "busy", icon: "✎", title: as ? "Save as a new script" : "Save this script", input: true,
      body: `Private to this computer, for ${this.conn()?.name ?? "this connection"}.`,
      actions: [
        { label: "Cancel", kind: "plain", run: cx => this.closeModal(cx) },
        { label: "Save", kind: "primary", run: cx => {
          const file = scriptFile(this.modalInput.value());
          if (!file) { this.modal.note = "Use a name without / or \\, not starting with a dot."; return cx.notify(); }
          if (file !== this.script.name && this.scripts.includes(file)) { this.modal.note = `${file} already exists: choose another name.`; return cx.notify(); }
          this.closeModal(cx); this.writeScript(file, cx);
        } },
      ] }, cx);
    this.modalInput.focus();
  }

  writeScript(file, cx) {
    const dir = this.dir(), text = this.sql.value();
    cx.spawn(async cx => {
      try {
        const r = await exec("mkdir", ["-p", dir]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || "could not make the scripts folder");
        // writeTextFile only replaces a file whose current text it is given (null = a new file).
        const path = `${dir}/${file}`;
        await writeTextFile(path, text, await readTextFile(path));
        this.script = { name: file, text };
        if (!this.scripts.includes(file)) this.scripts.unshift(file);
        this.applyNote = `Saved ${file}`;
      } catch (e) {
        this.showModal({ tone: "error", title: `Could not save ${file}`, body: String(e?.message ?? e), actions: [{ label: "OK", kind: "primary", run: cx => this.closeModal(cx) }] }, cx);
      }
      cx.notify();
    });
  }

  deleteScript(name, cx) {
    this.scriptsOpen = false;
    this.showModal({ tone: "confirm", title: `Delete ${name}?`, body: "The saved script is removed from this computer. This cannot be undone.",
      actions: [
        { label: "Cancel", kind: "plain", run: cx => this.closeModal(cx) },
        { label: "Delete", kind: "danger", run: cx => {
          this.closeModal(cx);
          cx.spawn(async cx => {
            await exec("rm", ["-f", "--", `${this.dir()}/${name}`]).catch(() => null);
            this.scripts = this.scripts.filter(x => x !== name);
            if (this.script.name === name) this.script = { name: null, text: "" };
            cx.notify();
          });
        } },
      ] }, cx);
  }

  // ---- what a connection's ⋯ (or right click) offers ----

  connMenu(c, cx) { this.connMenuId = this.connMenuId === c.id ? null : c.id; this.scriptsOpen = false; this.exporting = false; cx.notify(); }

  // The ⋯ dropdown, right under its connection's row (the list scrolls, so it follows the list's offset).
  connMenuView(t) {
    const list = this.conns(), i = list.findIndex(x => x.id === this.connMenuId);
    if (i < 0) return null;
    const c = list[i], top = CONN_HEAD + (i + 1) * CONN_ROW - (this.connScroll.offset()?.y ?? 0);
    const item = (id, label, color, run) => h_flex().id(id).h(28).px(10).items_center().rounded(6).cursor_pointer().text_size(12)
      .text_color(color ?? t.foreground).hover(s => s.bg(color ? color + "1a" : t.foreground + "14"))
      .on_click((_e, cx) => { this.connMenuId = null; run(cx); }).child(label);
    return v_flex().id("conn-menu").absolute().top(Math.max(CONN_HEAD + 4, top)).right(10).w(150).p(4).bg(t.popover).rounded(10).border_1().border_color(t.foreground + "1a").shadow_lg()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(item("cm-edit", "Edit", null, cx => { if (this.sel !== c.id) this.choose(c.id, cx); this.openForm(c, cx); }))
      .child(item("cm-clone", "Clone", null, cx => this.cloneConnection(c, cx)))
      .child(div().h(1).my(4).bg(t.border))
      .child(item("cm-delete", "Delete…", DANGER, cx => this.confirmDelete(c, cx)));
  }

  cloneConnection(c, cx) {
    const copy = cloneConn(this.conns(), c);
    setShared(spaceKey(this.space), upsert(this.conns(), copy));
    cx.spawn(async cx => {
      if (c.hasPassword) await exec(...keychainCopy(c.id, copy.id)).catch(() => null);
      this.choose(copy.id, cx);
      this.openForm(copy, cx);
      this.form.note = `A copy of ${c.name}: rename it and Save.`;
      cx.notify();
    });
  }

  confirmDelete(c, cx) {
    const dir = scriptsDir(appHome(), c.id);
    cx.spawn(async cx => {
      const n = (await exec(...listScriptsArgs(dir)).catch(() => ({ stdout: "" }))).stdout.split("\n").filter(Boolean).length;
      this.showModal({ tone: "error", title: `Delete ${c.name}?`,
        body: `Its saved password${n ? ` and its ${n} saved ${n === 1 ? "script" : "scripts"}` : ""} go too. The database itself is not touched.`,
        actions: [
          { label: "Cancel", kind: "plain", run: cx => this.closeModal(cx) },
          { label: "Delete", kind: "danger", run: cx => { this.closeModal(cx); this.deleteConnById(c.id, cx); } },
        ] }, cx);
    });
  }

  deleteConnById(id, cx) {
    const c = this.conns().find(x => x.id === id);
    if (!c) return;
    setShared(spaceKey(this.space), removeConn(this.conns(), id));
    exec("security", keychainArgs("delete", id)).catch(() => null);
    if (/^db[a-z0-9]+$/.test(id)) exec("rm", ["-rf", "--", scriptsDir(appHome(), id)]).catch(() => null);
    if (this.sel === id || this.form?.id === id) { this.sel = null; this.form = null; this.result = null; this.tables = []; this.scripts = []; }
    cx.notify();
  }

  deleteConn(cx) {
    const c = this.conn() ?? this.conns().find(x => x.id === this.form?.id);
    if (!c) return;
    setShared(spaceKey(this.space), removeConn(this.conns(), c.id));
    exec("security", keychainArgs("delete", c.id)).catch(() => null);
    this.sel = null; this.form = null; this.result = null; this.tables = [];
    cx.notify();
  }

  // ---- view ----

  button(id, label, t, onClick, primary, danger) {
    const solid = primary && !danger;
    return div().id(id).h(30).px(14).flex().flex_none().items_center().rounded(8).text_size(12).font_semibold().cursor_pointer().border_1()
      .border_color(danger ? DANGER + "80" : solid ? t.accent : t.foreground + "1f")
      .bg(danger ? DANGER + "1a" : solid ? t.accent : t.foreground + "08")
      .text_color(danger ? DANGER : solid ? t.background : t.foreground)
      .hover(s => s.bg(danger ? DANGER + "2e" : solid ? t.accent + "d9" : t.foreground + "14"))
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  // Which file the editor holds (● when it has unsaved changes), and the connection's saved scripts.
  fileBar(t) {
    const dirty = this.dirty() && this.sql.value().trim() !== "";
    const tool = (id, label, onClick) => h_flex().id(id).h(26).px(9).gap(6).items_center().rounded(7).text_size(11).cursor_pointer().text_color(t.muted)
      .hover(s => s.bg(t.foreground + "12").text_color(t.foreground)).on_click((_e, cx) => onClick(cx)).child(label);
    const bar = h_flex().h(38).flex_none().px(8).gap(6).items_center().border_b(1).border_color(t.border)
      .child(h_flex().id("script-name").h(26).max_w(360).px(10).gap(7).items_center().rounded(7).cursor_pointer()
        .bg(this.scriptsOpen ? t.foreground + "14" : t.foreground + "0a").border_1().border_color(t.foreground + "14")
        .hover(s => s.bg(t.foreground + "14")).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { this.scriptsOpen = !this.scriptsOpen; cx.notify(); })
        .child(svg("mods/omarchy-chrome/file-text.svg").size(12).flex_none().text_color(this.script.name ? t.accent : t.dim))
        .child(div().min_w(0).truncate().text_size(12).text_color(this.script.name ? t.foreground : t.dim).child(this.script.name ?? "Untitled query"))
        .child(svg("mods/omarchy-chrome/chevron-down.svg").size(10).flex_none().text_color(t.dim)))
      .when(dirty, el => el.child(dot("#ff9e64")).child(div().text_size(11).text_color("#ff9e64").child("unsaved")))
      .child(div().flex_1())
      .child(tool("scripts", `Scripts (${this.scripts.length})`, cx => { this.scriptsOpen = !this.scriptsOpen; cx.notify(); }).on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .child(tool("script-new", "New", cx => this.newScript(cx)))
      .child(tool("script-save", "Save", cx => this.saveScript(cx)).child(div().text_size(10).text_color(t.dim).child("⌘S")))
      .child(tool("script-saveas", "Save as…", cx => this.saveScript(cx, true)));
    return bar;
  }

  // The saved scripts, over the top of the editor (its last child, so the editor does not cover it).
  scriptsMenu(t) {
    // A scroll area wraps its element, so the absolute box is a plain div around it.
    return div().id("scripts-menu-box").absolute().top(2).left(8).w(340).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(v_flex().id("scripts-menu").w_full().max_h(280).overflow_y_scrollbar().p(5).gap(1)
      .bg(t.popover).rounded(10).border_1().border_color(t.foreground + "1a").shadow_lg()
      .when(!this.scripts.length, el => el.child(div().p(10).text_size(12).text_color(t.dim).child("No saved scripts for this connection yet. Write a query and Save (Cmd+S).")))
      .children(this.scripts.map((name, i) => h_flex().id(`sc-${i}`).h(30).px(8).gap(8).items_center().rounded(7).cursor_pointer()
        .bg(name === this.script.name ? t.accent + "1f" : t.foreground + "00").hover(s => s.bg(t.foreground + "12"))
        .on_click((_e, cx) => this.openScript(name, cx))
        .child(svg("mods/omarchy-chrome/file-text.svg").size(12).flex_none().text_color(name === this.script.name ? t.accent : t.dim))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(name))
        .child(div().id(`sc-del-${i}`).px(6).rounded(5).text_size(11).text_color(t.dim).hover(s => s.text_color(DANGER).bg(DANGER + "1a"))
          .on_click((_e, cx) => { cx.stop_propagation(); this.deleteScript(name, cx); }).child("✕")))));
  }

  // A height saved in a taller panel would push the results out of sight: the results keep their minimum.
  editorFits() {
    return this.mainHeight ? Math.max(EDITOR_MIN, Math.min(this.editorHeight, this.mainHeight - RESULTS_MIN - CHROME_H)) : this.editorHeight;
  }

  // While the line under the editor is held: the editor follows the pointer, both sides keeping their minimum.
  dragSplit(e, cx) {
    if (!this.split) return;
    if (e.pressed_button !== "left") return this.endSplit(cx);   // released outside the window
    const zoom = Number(settings()?.zoom) || 1;
    const max = Math.max(EDITOR_MIN, (this.mainHeight || 600) - RESULTS_MIN - CHROME_H);
    const h = Math.round(Math.min(max, Math.max(EDITOR_MIN, this.split.h + (e.position.y - this.split.y) / zoom)));
    if (h !== this.editorHeight) { this.editorHeight = h; cx.notify(); }
  }

  endSplit(cx) {
    if (!this.split) return;
    this.split = null;
    try { localStorage.setItem("omarchy-db.editor-height", String(this.editorHeight)); } catch {}
    cx.notify();
  }

  sidebar(t) {
    const list = this.conns();
    const menu = this.connMenuView(t);
    const scrolls = list.length * CONN_ROW > CONN_BOX;
    return v_flex().relative().w(270).flex_none().h_full().border_r(1).border_color(t.border).bg(t.chrome)
      .child(h_flex().h(CONN_HEAD).flex_none().px(14).gap(10).items_center()
        .child(div().size(28).flex_none().rounded(8).flex().items_center().justify_center().bg(t.accent + "22").border_1().border_color(t.accent + "44")
          .child(svg("mods/omarchy-tabs/icons/db.svg").size(14).text_color(t.accent)))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Databases"))
          .child(div().truncate().text_size(10).text_color(t.dim).child(`space: ${this.space?.name ?? "?"}`)))
        .child(div().id("conn-new").size(28).flex_none().rounded(8).flex().items_center().justify_center().cursor_pointer().tooltip("New connection")
          .bg(t.foreground + "0a").border_1().border_color(t.foreground + "1f").text_color(t.muted)
          .hover(s => s.bg(t.foreground + "18").text_color(t.foreground)).on_click((_e, cx) => this.openForm(null, cx))
          .child(svg("mods/omarchy-chrome/plus.svg").size(14))))
      // A box as tall as the list (CONN_BOX at most) holding the scroll area: the scroll needs a definite height.
      // Each row keeps its height (flex_none); past the box it scrolls with a bar.
      .child(div().relative().flex_none().h(list.length ? Math.min(list.length * CONN_ROW, CONN_BOX) : 72).px(8).child(v_flex().id("conn-list").size_full().overflow_y_scroll().track_scroll(this.connScroll)
        .children(list.map(c => {
          const on = c.id === this.sel;
          return div().id(`conn-row-${c.id}`).flex_none().h(CONN_ROW).pb(2).child(h_flex().id(`conn-${c.id}`).size_full().pl(8).pr(scrolls ? 16 : 6).gap(10).items_center().cursor_pointer()
            .rounded(9).border_1().border_color(on ? t.accent + "3d" : t.foreground + "00")
            .bg(on ? t.accent + "1c" : t.foreground + "00").hover(s => s.bg(on ? t.accent + "24" : t.foreground + "0c"))
            .on_click((_e, cx) => this.choose(c.id, cx))
            .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.connMenu(c, cx); })
            .child(connTile(c))
            .child(v_flex().flex_1().min_w(0)
              .child(div().truncate().text_size(12).font_semibold().text_color(c.production ? PROD_TEXT : on ? t.foreground : t.muted).child(c.name))
              .child(div().truncate().text_size(10).text_color(t.dim).child(connWhere(c))))
            .when(Boolean(c.production), el => el.child(dot(DANGER).tooltip("Production: read-only")))
            .child(div().id(`conn-more-${c.id}`).size(22).flex_none().rounded(6).flex().items_center().justify_center().text_size(13).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .bg(this.connMenuId === c.id ? t.foreground + "18" : t.foreground + "00")
              .text_color(t.dim).hover(s => s.bg(t.foreground + "18").text_color(t.foreground))
              .on_click((_e, cx) => { cx.stop_propagation(); this.connMenu(c, cx); }).child("⋯")));
        }))
        .when(!list.length, el => el.child(v_flex().p(8).gap(4)
          .child(div().text_size(12).text_color(t.muted).child("No connections in this space yet."))
          .child(div().id("conn-new-empty").text_size(12).text_color(t.accent).cursor_pointer().hover(s => s.text_color(t.foreground))
            .on_click((_e, cx) => this.openForm(null, cx)).child("Add one"))))
        )
        // A scrollbar always shown at the side, like a browser's, once the list is longer than its box.
        .when(scrolls, el => el.child(Scrollbar.vertical("conn-list").mode("always").absolute().inset_0())))
      .when(Boolean(this.sel), el => el.child(div().mx(14).mt(8).h(1).flex_none().bg(t.border)).child(this.tablesView(t)))
      .when(Boolean(menu), el => el.child(menu));
  }

  // Thousands of tables are normal: a filter, and a virtual list that draws only the rows in view.
  tablesView(t) {
    const q = this.tableFilter.value().trim().toLowerCase();
    const shown = this.tables.map((r, i) => i).filter(i => !q || `${this.tables[i][0]}.${this.tables[i][1]}`.toLowerCase().includes(q));
    const label = ([schema, name]) => (schema && this.multiSchema ? `${schema}.${name}` : name);
    return v_flex().flex_1().min_h(0)
      .child(h_flex().px(14).pt(12).pb(8).gap(6).items_center()
        .child(div().flex_1().text_size(11).font_semibold().text_color(t.muted).child("Tables"))
        .child(div().text_size(11).text_color(t.dim).child(q ? `${shown.length} of ${this.tables.length}` : String(this.tables.length))))
      .when(this.tables.length > 8, el => el.child(h_flex().mx(10).mb(8).h(30).px(10).gap(8).items_center().rounded(8)
        .border_1().border_color(t.foreground + "1f").bg(t.background)
        .child(svg("mods/omarchy-chrome/search.svg").size(12).flex_none().text_color(t.dim))
        .child(Input.new(this.tableFilter).flex_1().min_w(0).h_full().items_center().text_size(12))))
      .child(div().id("tables-box").flex_1().min_h(0)
        .on_size_change((size, cx) => { const h = Math.max(40, Math.floor(size.height / (Number(settings()?.zoom) || 1))); if (Math.abs(h - this.tablesHeight) > 2) { this.tablesHeight = h; cx.notify(); } })
        .child(uniform_list("tables", shown.length, i => String(shown[i]), range => {
          const out = [];
          for (let k = range.start; k < range.end; k++) {
            out.push(h_flex().h(26).mx(6).px(8).gap(8).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.foreground + "0e"))
              .child(div().text_size(11).text_color(t.dim).child("▦"))
              .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(label(this.tables[shown[k]]))));
          }
          return out;
        }).h(this.tablesHeight).w_full()
          .on_item_click((key, cx) => {
            const c = this.conn(), row = this.tables[Number(key)];
            if (!c || !row) return;
            const sql = previewSql(c.engine, c.engine === "sqlite" ? "" : row[0], row[1]);
            this.sql.set_value(sql); this.runSql(sql, cx);
          })));
  }

  formView(t) {
    const f = this.form, c = { engine: f.engine };
    // In a row, fields share its width; alone, a field takes the full width (and never grows downwards).
    const field = (k, label, inRow = false) => v_flex().gap(4).when(inRow, el => el.flex_1().min_w(0)).when(!inRow, el => el.w_full())
      .child(div().text_size(11).text_color(t.dim).child(label))
      .child(Input.new(this.inputs[k]).h(32).px(10).items_center().rounded(8).border_1().border_color(t.foreground + "1f").bg(t.chrome).text_size(12));
    const engines = h_flex().gap(6).flex_wrap().children(Object.entries(ENGINES).map(([key, e]) => h_flex().id(`eng-${key}`).h(32).px(10).gap(8).items_center().rounded(8).text_size(12)
      .cursor_pointer().border_1().border_color(f.engine === key ? COLORS[key] : t.border).bg(f.engine === key ? COLORS[key] + "22" : t.foreground + "00")
      .text_color(f.engine === key ? t.foreground : t.muted).hover(s => s.text_color(t.foreground))
      .on_click((_e, cx) => { if (!this.inputs.port.value().trim() || Number(this.inputs.port.value()) === ENGINES[f.engine].port) this.inputs.port.set_value(String(e.port || "")); f.engine = key; cx.notify(); })
      .child(connTile({ engine: key }, 20)).child(e.label)));
    return v_flex().flex_1().min_w(0).h_full().p(18).gap(14).max_w(820)
      .child(div().text_size(15).font_semibold().text_color(t.foreground).child(f.id && this.conns().some(x => x.id === f.id) ? "Edit connection" : "New connection"))
      .child(div().text_size(12).text_color(t.dim).child(`Only this space (${this.space?.name}) sees it. The password goes to the Keychain, never to a file or the kdesk repository.`))
      .child(field("name", "Name"))
      .child(engines)
      // Its color: the engine's own unless one is picked here.
      .child(h_flex().gap(8).items_center()
        .child(div().text_size(11).text_color(t.dim).child("Color"))
        .child(connIcon({ engine: f.engine, color: f.color }, 16))
        .children(CONN_COLORS.map((col, i) => div().id(`col-${i}`).size(18).flex_none().rounded(9).cursor_pointer().bg(col)
          .border_2().border_color(f.color === col ? t.foreground : col).hover(s => s.border_color(t.foreground))
          .on_click((_e, cx) => { f.color = f.color === col ? null : col; cx.notify(); })))
        .child(div().id("col-auto").px(8).h(22).flex().items_center().rounded(6).cursor_pointer().text_size(11).border_1()
          .border_color(f.color ? t.border : t.accent).text_color(f.color ? t.dim : t.foreground).hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { f.color = null; cx.notify(); }).child("Engine")))
      .child(c.engine === "sqlite" ? field("file", "Database file (full path)")
        : v_flex().gap(14)
          .child(h_flex().gap(10).child(field("host", "Host", true)).child(field("port", "Port", true)))
          .child(h_flex().gap(10).child(field("user", "User", true)).child(field("password", f.hasPassword ? "Password (saved; type to change)" : "Password", true)))
          .child(h_flex().gap(10).child(field("database", c.engine === "oracle" ? "Service name" : "Database", true)).child(field("ssh", "SSH host (optional: tunnel through it)", true))))
      .child(h_flex().id("prod").gap(8).items_center().cursor_pointer().on_click((_e, cx) => { f.production = !f.production; cx.notify(); })
        .child(div().size(16).rounded(4).border_1().border_color(f.production ? DANGER : t.foreground + "33").bg(f.production ? DANGER : t.foreground + "00"))
        .child(div().text_size(12).text_color(f.production ? DANGER : t.muted).child("Production: read-only. Nothing here can change its data; only DEV connections can")))
      .when(Boolean(f.note), el => el.child(div().text_size(12).text_color(/^Connected/.test(f.note) ? "#49cc90" : /…$/.test(f.note) ? t.dim : DANGER).child(f.note)))
      .child(h_flex().gap(8)
        .child(this.button("f-test", "Test", t, cx => this.saveForm(cx, true)))
        .child(this.button("f-save", "Save", t, cx => this.saveForm(cx, false), true))
        .child(div().flex_1())
        .when(Boolean(f.id && this.conns().some(x => x.id === f.id)), el => el.child(this.button("f-delete", "Delete", t, cx => this.confirmDelete(this.conns().find(x => x.id === f.id), cx), false, true)))
        .child(this.button("f-cancel", "Cancel", t, cx => { this.form = null; cx.notify(); })));
  }

  cell(v, t) {
    if (v === null || v === undefined) return div().text_size(11).italic().text_color(t.dim).child("NULL");
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return div().text_size(12).text_color(typeof v === "number" ? "#7aa2f7" : t.foreground).child(s.length > 200 ? `${s.slice(0, 200)}…` : s);
  }

  // The rows to draw, as indexes into the result (new rows last, after its length).
  order() {
    const rows = this.result?.rows ?? [], idx = rows.map((_, i) => i);
    const extra = this.pending.inserts.map((_, k) => rows.length + k);
    if (!this.sort) return [...idx, ...extra];
    const { col, dir } = this.sort;
    return [...idx.sort((ia, ib) => {
      const x = rows[ia][col], y = rows[ib][col];
      if (x === y) return 0;
      if (x === null) return 1; if (y === null) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
    }), ...extra];
  }

  grid(t) {
    const r = this.result, order = this.order(), width = 50 + r.columns.length * COL, n = r.rows.length;
    const changed = "#fca130", added = "#49cc90";
    const header = h_flex().h(ROW + 2).flex_none().w(width).bg(t.foreground + "08").border_b(1).border_color(t.border)
      .child(div().w(50).flex_none())
      .children(r.columns.map((name, i) => h_flex().id(`hd-${i}`).w(COL).flex_none().h_full().px(8).gap(4).items_center().border_l(1).border_color(t.border)
        .cursor_pointer().hover(s => s.bg(t.foreground + "0c"))
        .on_click((_e, cx) => { this.sort = this.sort?.col === i ? (this.sort.dir === 1 ? { col: i, dir: -1 } : null) : { col: i, dir: 1 }; cx.notify(); })
        .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().text_color(t.muted).child(name))
        .when(this.sort?.col === i, el => el.child(div().text_size(10).text_color(t.accent).child(this.sort.dir === 1 ? "▲" : "▼")))));
    const body = uniform_list("rows", order.length, i => String(order[i]), range => {
      const out = [];
      for (let i = range.start; i < range.end; i++) {
        const ri = order[i], isNew = ri >= n, deleted = this.pending.deletes.includes(ri), selected = this.selRow === ri;
        const tint = deleted ? DANGER + "26" : isNew ? added + "1a" : selected ? t.accent + "1f" : i % 2 ? t.foreground + "04" : t.foreground + "00";
        out.push(h_flex().h(ROW).w(width).items_center().border_b(1).border_color(t.border + "66").bg(tint)
          .child(div().w(50).flex_none().px(8).text_size(11).text_color(deleted ? DANGER : isNew ? added : selected ? t.accent : t.dim)
            .child(deleted ? "✕" : isNew ? "+" : String(ri + 1)))
          .children(r.columns.map((_, j) => {
            const dirty = !isNew && this.pending.edits[ri] && j in this.pending.edits[ri];
            return div().w(COL).flex_none().h_full().px(10).flex().items_center().border_l(1).border_color(t.border + "40")
              .overflow_hidden().bg(dirty ? changed + "2e" : t.foreground + "00").child(this.cell(this.shownValue(ri, j), t));
          })));
      }
      return out;
    }).h(this.gridHeight - (this.fields.length ? ROW + 8 : 0)).w(width)
      .on_item_click((key, cx) => this.selectRow(Number(key), cx));
    // The row editor: one input per column, right under its header, for the selected row.
    const editor = this.fields.length ? h_flex().h(ROW + 8).w(width).items_center().bg(t.accent + "14").border_b(1).border_color(t.accent)
      .child(div().w(50).flex_none().px(6).text_size(10).text_color(t.accent).child(this.selRow >= n ? "new" : `row ${this.selRow + 1}`))
      .children(this.fields.map((state, j) => h_flex().w(COL).flex_none().h_full().px(3).gap(2).items_center().border_l(1).border_color(t.border)
        .child(Input.new(state).flex_1().min_w(0).h(ROW - 4).px(6).items_center().rounded(6).border_1().border_color(t.border).bg(t.background).text_size(12))
        .child(div().id(`null-${j}`).px(3).text_size(9).text_color(t.dim).cursor_pointer().hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { state.set_value(""); this.setValue(this.selRow, j, null, cx); }).child("NULL")))) : null;
    // Sideways scrolling is the panel's own: the row list scrolls only down, and a sideways scroll
    // area around it never got the wheel. The table slides left by gridX inside a clipped box.
    const zoom = Number(settings()?.zoom) || 1, max = Math.max(0, width - (this.gridViewW ?? width)), x = Math.min(this.gridX ?? 0, max);
    const slide = (to, cx) => { const next = Math.max(0, Math.min(max, to)); if (next !== x) { this.gridX = next; cx.notify(); } };
    const track = Math.max(40, this.gridViewW ?? 0), thumb = max > 0 ? Math.max(24, track * (track / width)) : 0;
    return div().id("grid-x").flex_1().min_h(0).relative().overflow_hidden()
      .on_size_change((size, cx) => {
        const h = Math.max(60, Math.floor(size.height / zoom) - ROW - 4), w = size.width / zoom;
        if (Math.abs(h - this.gridHeight) > 2 || Math.abs(w - (this.gridViewW ?? 0)) > 2) { this.gridHeight = h; this.gridViewW = w; cx.notify(); }
      })
      // A trackpad's sideways swipe, or Shift with the wheel. Up and down stay the list's.
      .on_scroll_wheel((e, cx) => { const dx = e.delta.x || (e.modifiers?.shift ? e.delta.y : 0); if (dx) slide(x - dx / zoom, cx); })
      .on_window_mouse_move((e, cx) => {
        if (!this.gridDrag) return;
        if (e.pressed_button !== "left") { this.gridDrag = null; cx.notify(); return; }
        slide(this.gridDrag.from + ((e.position.x - this.gridDrag.x) / zoom) * (max / Math.max(1, track - thumb)), cx);
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.gridDrag) { this.gridDrag = null; cx.notify(); } })
      .child(v_flex().w(width).flex_none().ml(-x).child(header).when(Boolean(editor), el => el.child(editor)).child(body))
      .when(max > 0, el => el.child(div().id("grid-hbar").absolute().left(0).right(0).bottom(0).h(16).bg(t.chrome + "cc").border_t(1).border_color(t.border)
        .child(div().id("grid-hthumb").absolute().top(3).h(10).w(thumb).left((x / max) * (track - thumb)).rounded(5)
          .bg(this.gridDrag ? t.accent : t.muted).hover(s => s.bg(t.foreground)).cursor_pointer()
          .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.gridDrag = { x: e.position.x, from: x }; cx.notify(); }))));
  }

  // A quiet message in the middle of the results card: running, an error, or what to do next.
  emptyResult(t, icon, text, hint, color) {
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(10).p(24)
      .child(div().size(36).rounded(10).flex().items_center().justify_center().bg((color ?? t.accent) + "1c")
        .child(svg(icon).size(16).text_color(color ?? t.accent)))
      .child(div().max_w(520).text_size(12).text_color(color === DANGER ? DANGER : t.muted).child(text))
      .when(Boolean(hint), el => el.child(div().text_size(11).text_color(t.dim).child(hint)));
  }

  // While a query runs: a bar sweeping along the top, rows that pulse where the results will be, a turning spinner.
  loadingView(t) {
    const widths = [[120, 180, 90, 150], [100, 140, 120, 170], [130, 160, 80, 140], [90, 190, 110, 120]];
    const block = (w, h) => div().w(w).h(h).flex_none().rounded(4).bg(t.foreground + "14");
    return v_flex().size_full().min_h(0)
      .child(div().absolute().top(0).left(0).w(160).h(2).rounded(1).bg(t.accent)
        .loop("left", { from: -160, to: 900, period: 2400, easing: "ease-in-out" }))
      .child(h_flex().h(46).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg("mods/omarchy-tabs/icons/spinner.svg").size(13).text_color(t.accent).spin(900))
        .child(div().text_size(12).font_semibold().text_color(t.foreground).child("Running…"))
        .child(div().text_size(11).text_color(t.dim).child(this.conn()?.name ?? "")))
      .child(h_flex().h(ROW + 2).flex_none().px(10).gap(20).items_center().bg(t.foreground + "08").border_b(1).border_color(t.border)
        .children([70, 110, 60, 90].map(w => block(w, 9))))
      .child(v_flex().flex_1().min_h(0).overflow_hidden()
        .loop("opacity", { from: 0.35, to: 1, period: 1400 })
        .children(Array.from({ length: 12 }, (_, i) => h_flex().h(ROW).flex_none().px(10).gap(20).items_center()
          .border_b(1).border_color(t.border + "55").children(widths[i % widths.length].map(w => block(w * 0.6, 8))))));
  }

  resultView(t) {
    const card = el => v_flex().relative().flex_1().min_h(0).rounded(12).border_1().border_color(t.border).bg(t.chrome).overflow_hidden().child(el);
    if (this.busy) return card(this.loadingView(t));
    if (this.error) return card(this.emptyResult(t, "mods/omarchy-chrome/x.svg", this.error, null, DANGER));
    const r = this.result;
    if (!r) return card(this.conn()
      ? this.emptyResult(t, "mods/omarchy-tabs/icons/db.svg", "Write SQL and run it, or click a table on the left.", "⌘↵ runs the query, or only the selected lines")
      : this.emptyResult(t, "mods/omarchy-chrome/server.svg", "Choose a connection on the left, or add one with +."));
    const count = this.pendingCount(), c = this.conn(), rowSel = this.selRow !== null && this.selRow !== undefined;
    const tool = (id, label, onClick, color, lit) => h_flex().id(id).h(28).px(10).gap(6).items_center().rounded(7).text_size(12).cursor_pointer()
      .border_1().border_color(lit ? t.accent + "55" : t.foreground + "1a").bg(lit ? t.accent + "14" : t.foreground + "08")
      .text_color(color ?? (lit ? t.accent : t.muted)).hover(s => s.bg(lit ? t.accent + "24" : t.foreground + "14").text_color(color ?? (lit ? t.accent : t.foreground)))
      .on_click((_e, cx) => onClick(cx)).child(label);
    const status = h_flex().h(46).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().text_size(12).font_semibold().text_color(t.foreground).child(r.columns.length ? `${r.rows.length} ${r.rows.length === 1 ? "row" : "rows"}` : r.note))
      .child(div().text_size(11).text_color(t.dim).child(`in ${r.ms} ms`))
      .when(Boolean(this.editable), el => el.child(h_flex().gap(4).text_size(11).text_color(t.dim).child("editing").child(div().text_color(t.accent).child(this.editable.target.table))))
      .when(Boolean(this.readOnly), el => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(this.readOnly)))
      .when(Boolean(this.applyNote), el => el.child(div().min_w(0).truncate().text_size(11)
        .text_color(/^(Saved|Copied)/.test(this.applyNote) ? "#9ece6a" : DANGER).child(this.applyNote)))
      .child(div().flex_1())
      .when(Boolean(this.editable), el => el
        .when(!rowSel, e => e.child(div().text_size(11).text_color(t.dim).child("Click a row to edit it")))
        .child(tool("row-add", "+ Row", cx => this.addRow(cx)))
        .when(rowSel, e => e.child(tool("row-del", "Delete row", cx => this.deleteRow(cx), DANGER))))
      .when(r.columns.length > 0, el => el
        .child(tool("copy-json", "Copy JSON", cx => this.exportTo("json", "copy", cx), null, true))
        .child(tool("export", "Export", cx => { this.exporting = !this.exporting; cx.notify(); })
          .child(svg("mods/omarchy-chrome/chevron-down.svg").size(10).text_color(t.dim))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())));
    // Unsaved edits: what they are, and Discard or Save, along the bottom of the card.
    const pending = count > 0 && !this.review ? h_flex().h(40).flex_none().px(12).gap(8).items_center().border_t(1).border_color(t.border).bg(t.background + "80")
      .child(div().text_size(11).text_color(t.muted).child(`${count} pending ${count === 1 ? "change" : "changes"} in`))
      .child(div().text_size(11).font_semibold().text_color(t.foreground).child(this.editable?.target.table ?? "this table"))
      .child(div().flex_1())
      .child(tool("discard", "Discard", cx => { this.resetPending(); cx.notify(); }))
      .child(h_flex().id("save-changes").h(28).px(12).items_center().rounded(7).cursor_pointer().bg(c?.production ? DANGER : "#ff9e64")
        .text_color(t.background).text_size(12).font_semibold().hover(s => s.bg((c?.production ? DANGER : "#ff9e64") + "cc"))
        .on_click((_e, cx) => this.startReview(cx)).child(`Save changes (${count})`)) : null;
    const exportMenu = v_flex().id("export-menu").absolute().top(44).right(10).w(240).p(5).gap(1).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .bg(t.popover).rounded(10).border_1().border_color(t.foreground + "1a").shadow_lg()
      .children(Object.entries(FORMATS).map(([f, label]) => h_flex().id(`x-${f}`).h(30).pl(10).pr(4).gap(4).items_center().rounded(7).hover(s => s.bg(t.foreground + "0a"))
        .child(div().flex_1().text_size(12).text_color(t.foreground).child(label))
        .child(tool(`x-copy-${f}`, "Copy", cx => this.exportTo(f, "copy", cx)).h(24))
        .child(tool(`x-save-${f}`, "Save", cx => this.exportTo(f, "save", cx)).h(24))));
    return v_flex().relative().flex_1().min_h(0).rounded(12).border_1().border_color(t.border).bg(t.chrome).overflow_hidden().track_focus(this.gridHandle)
      .opacity(this.reveal ? 0 : 1).when(!this.reveal, el => el.transition("opacity", { duration: 260, easing: "ease-out" }))
      .on_key_down((e, cx) => { if (e.key === "escape" && !this.modal && this.escape(cx)) cx.stop_propagation(); })
      .child(status)
      .when(Boolean(this.review), el => el.child(this.reviewView(t)))
      .when(!this.review && r.columns.length > 0, el => el.child(this.grid(t)))
      .when(Boolean(pending), el => el.child(pending))
      .when(Boolean(this.exporting), el => el.child(exportMenu));
  }

  // The SQL that will run, before it does.
  reviewView(t) {
    const rv = this.review, c = this.conn();
    return v_flex().flex_1().min_h(0).p(14).gap(10)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(`Review ${rv.statements.length} ${rv.statements.length === 1 ? "change" : "changes"}`))
      .child(div().text_size(12).text_color(t.dim).child("They run in one transaction: if any fails, none stays. First every changed or deleted row is counted; if one is gone or not unique, nothing runs."))
      .when(Boolean(c?.production), el => el.child(div().p(10).rounded(8).text_size(12).text_color(DANGER).bg(DANGER + "14").border_1().border_color(DANGER + "66")
        .child(rv.confirmed ? "PRODUCTION: confirm below, on the left, to run these changes." : "This is a PRODUCTION connection.")))
      .child(v_flex().id("review-sql").flex_1().min_h(0).overflow_y_scrollbar().p(10).gap(6).rounded(8).bg(t.background).border_1().border_color(t.border)
        .children(rv.statements.map((sql, i) => div().id(`rs-${i}`).text_size(12).text_color(t.foreground).child(`${sql};`))))
      .child(h_flex().gap(8).justify_end()
        .child(this.button("rv-cancel", "Cancel", t, cx => { this.review = null; cx.notify(); }))
        .when(!rv.confirmed, el => el.child(this.button("rv-apply", this.busy ? "Applying…" : "Apply", t, cx => this.apply(cx), true, Boolean(c?.production)))))
      .when(Boolean(rv.confirmed), el => el.child(h_flex().gap(8)
        .child(this.button("rv-prod", this.busy ? "Applying…" : "Yes, apply to PRODUCTION", t, cx => this.apply(cx), true, true))));
  }

  render(cx) {
    const t = theme();
    if (checking() || !this.inputs) return div();
    const c = this.conn();
    return h_flex().id("db-root").relative().size_full().bg(t.background).text_color(t.foreground)
      // A click anywhere else closes an open dropdown (the click still does what it does there).
      .on_mouse_down("left", (_e, cx) => { if (this.scriptsOpen || this.exporting || this.connMenuId) { this.scriptsOpen = false; this.exporting = false; this.connMenuId = null; cx.notify(); } })
      .child(this.sidebar(t))
      .child(this.form ? this.formView(t) : v_flex().id("db-main").relative().flex_1().min_w(0).h_full().p(12).gap(8)
        .on_size_change((size, cx) => { this.mainHeight = size.height / (Number(settings()?.zoom) || 1); cx.notify(); })
        .on_window_mouse_move((e, cx) => this.dragSplit(e, cx))
        .on_window_mouse_up("left", (_e, cx) => this.endSplit(cx))
        .child(h_flex().h(44).flex_none().px(4).gap(12).items_center()
          .when(Boolean(c), el => el
            .child(connTile(c, 34))
            .child(v_flex().min_w(0).gap(2)
              .child(div().truncate().text_size(15).font_semibold().text_color(c.production ? PROD_TEXT : t.foreground).child(c.name))
              .child(h_flex().gap(8).min_w(0)
                .child(div().truncate().text_size(11).text_color(t.dim).child(`${ENGINES[c.engine].label} on ${connWhere(c)}`))
                .child(div().flex_none().text_size(11).text_color(c.production ? PROD_TEXT : "#9ece6a").child(c.production ? "production, read-only" : "development, editable")))))
          .child(div().flex_1())
          .when(Boolean(c), el => el.child(this.button("edit-conn", "Edit connection", t, cx => this.openForm(c, cx))))
          .child(h_flex().id("run").h(32).px(14).gap(8).items_center().rounded(8).cursor_pointer().bg(c ? t.accent : t.border)
            .text_color(t.background).text_size(12).font_semibold().hover(s => s.bg(t.accent + "d9"))
            .on_click((_e, cx) => this.runSql(this.editorSql(), cx))
            .child(svg("mods/omarchy-http/icons/send.svg").size(11)).child(this.busy ? "Running…" : "Run")
            .child(kbd("⌘↵", t.background))))
        // The editor card: the script bar over the SQL.
        .child(v_flex().flex_none().rounded(12).border_1().border_color(t.border).bg(t.chrome)
          .when(Boolean(c), el => el.child(this.fileBar(t)))
          .child(div().id("sql-box").relative().h(this.editorFits()).flex_none().px(4).py(6)
            // Cmd/Ctrl+Enter and Cmd/Ctrl+S are key bindings (init), so they reach here before the editor would turn the
            // Enter into a new line over the selection.
            .key_context("OmarchyDbSql")
            .on_action("omarchy-db.run", (_e, cx) => this.runSql(this.editorSql(), cx))
            .on_action("omarchy-db.save", (_e, cx) => this.saveScript(cx))
            // Fallback when the bindings above are gone: reloading keys.json rebuilds the keymap without them. Only
            // reached when no binding took the chord, so it never runs twice.
            .on_key_down((e, cx) => {
              if (e.keystroke === "cmd-enter") this.runSql(this.editorSql(), cx);
              else if (e.keystroke === "cmd-s") this.saveScript(cx);
              else return;
              cx.stop_propagation();
            })
            .child(Editor.new(this.sql).size_full())
            .when(Boolean(c && this.scriptsOpen), el => el.child(this.scriptsMenu(t)))))
        // Drag this handle to give the editor or the results more room.
        .child(div().id("sql-split").h(12).flex_none().cursor_row_resize().flex().items_center().justify_center()
          .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.split = { y: e.position.y, h: this.editorFits() }; cx.notify(); })
          .child(div().id("sql-split-grip").w(44).h(4).rounded(2).bg(this.split ? t.accent : t.foreground + "26")))
        .child(this.resultView(t)))
      .when(Boolean(this.modal), el => el.child(this.modalView(t)));
  }
}
