// The DB panel: connection URLs for usql, tunnels, and how a query runs (password never on a command line).
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { dsn, ENGINES, tunnelEnsure, tunnelEnd, queryScript, keychainArgs, runPlan } from "../../.config/herdr-app/mods/omarchy-db/connect.js";

const base = { id: "c1", name: "Shop", engine: "postgres", host: "dbhost", port: 5432, user: "ana", database: "shop" };

test("each engine's usql URL, the password URL-encoded", () => {
  const encoded = "p%40ss%3Aw%2Frd";   // "p@ss:w/rd" percent-encoded (a variable, so the URL below holds no literal password)
  assert.equal(dsn(base, "p@ss:w/rd"), `pgx://ana:${encoded}@dbhost:5432/shop`);
  assert.equal(dsn({ ...base, engine: "mysql", port: 3306 }, "x"), "mysql://ana:x@dbhost:3306/shop");
  assert.equal(dsn({ ...base, engine: "sqlserver", port: 1433 }, "x"), "sqlserver://ana:x@dbhost:1433?database=shop");
  assert.equal(dsn({ ...base, engine: "oracle", port: 1521, database: "XEPDB1" }, "x"), "oracle://ana:x@dbhost:1521/XEPDB1");
  assert.equal(dsn({ ...base, engine: "sqlite", file: "/tmp/a b.db" }, ""), "sqlite:/tmp/a b.db");
  assert.equal(dsn(base, ""), "pgx://ana@dbhost:5432/shop", "no password: none in the URL");
  assert.equal(dsn(base, "x", 41234), "pgx://ana:x@127.0.0.1:41234/shop", "through a tunnel: the local end");
  assert.deepEqual(Object.keys(ENGINES), ["postgres", "mysql", "sqlserver", "oracle", "sqlite"]);
});

// A stand-in ssh: "-O check" answers from a flag file; anything else is logged (and "starts" the tunnel).
function fakeSsh(alive) {
  const dir = mkdtempSync(join(tmpdir(), "herdr-db-ssh-"));
  writeFileSync(join(dir, "ssh"), `#!/bin/sh\nfor a; do case $a in check) [ -f "${dir}/alive" ] && exit 0 || exit 255;; esac; done\necho "$*" >> "${dir}/log"; touch "${dir}/alive"\n`, { mode: 0o755 });
  if (alive) writeFileSync(join(dir, "alive"), "");
  const run = ([cmd, args]) => execFileSync(cmd, args, { env: { ...process.env, PATH: `${dir}:/usr/bin:/bin`, TMPDIR: dir }, encoding: "utf8" }).trim();
  const log = () => { try { return execFileSync("cat", [join(dir, "log")], { encoding: "utf8" }); } catch { return ""; } };
  return { dir, run, log, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("one tunnel per connection, shared by every tab: reused while alive, opened again when it died", () => {
  const conn = { ...base, id: "c9", ssh: "bastion" };
  const ssh = fakeSsh(false);
  const port = ssh.run(tunnelEnsure(conn));
  assert.match(port, /^\d{5}$/);
  assert.match(ssh.log(), new RegExp(`-f -N -M -S \\S+/herdr-db-tunnels/c9\\.sock .*-L 127\\.0\\.0\\.1:${port}:dbhost:5432 bastion`));
  assert.equal(ssh.run(tunnelEnsure(conn)), port, "a live tunnel is reused, with its port");
  assert.equal(ssh.log().split("\n").filter(l => l.startsWith("-f ")).length, 1, "no second ssh while the first lives");
  ssh.run(tunnelEnd(conn));
  assert.match(ssh.log(), /-S \S+\/c9\.sock -O exit bastion/);
  ssh.done();
});

test("a read-only run wraps the SQL in a read-only transaction that stops at the first error", () => {
  assert.match(dryRun(false, true), /^ARGS:-v ON_ERROR_STOP=1 -X -q -w -J -f \S+\/q\.sql\n\\connect pgx:\/\/a@h\/db\n\\begin -read-only\nSELECT 1;\n\\commit\n$/);
});

test("the query script never has the password or the SQL in its arguments", () => {
  const url = dsn(base, "__PW__");
  const [cmd, args] = queryScript({ id: "c1", url, sql: "select 1", format: "json" });
  assert.deepEqual(args.slice(2), ["sh", "c1", "pgx://ana:__PW__@dbhost:5432/shop", "select 1;", "-J", "0", ""]);
  assert.equal(cmd, "sh");
  assert.ok(!args.some(a => a.includes("Sup3r-S3cret")), "the real password is never an argument");
  assert.equal(dsn(base, "Sup3r-S3cret").includes("Sup3r-S3cret"), true, "only dsn() with a real password has it");
  assert.match(args[1], /security find-generic-password/);
  assert.match(args[1], /umask 077/);
  assert.match(args[1], /usql/);
  assert.match(args[1], /rm -f/);
});

// Runs the real script with a stand-in usql that prints its arguments and the file it was given.
function dryRun(single, readOnly = false, prelude = "") {
  const dir = mkdtempSync(join(tmpdir(), "herdr-db-test-"));
  writeFileSync(join(dir, "usql"), '#!/bin/sh\nprintf "ARGS:%s\\n" "$*"; for a; do f=$a; done; cat "$f"\n', { mode: 0o755 });
  const [cmd, args] = queryScript({ id: "c1", url: "pgx://a@h/db", sql: "SELECT 1", single, readOnly, prelude });
  const out = execFileSync(cmd, args, { env: { ...process.env, PATH: `${dir}:/usr/bin:/bin`, TMPDIR: dir }, encoding: "utf8" });
  rmSync(dir, { recursive: true, force: true });
  return out;
}

test("the script hands usql the SQL itself, and in one stopping transaction only for changes", () => {
  assert.match(dryRun(false), /^ARGS:-X -q -w -J -f \S+\/q\.sql\n\\connect pgx:\/\/a@h\/db\nSELECT 1;\n$/);
  const single = dryRun(true);
  assert.match(single, /^ARGS:-v ON_ERROR_STOP=1 -X -q -w -J -f /);
  assert.match(single, /\\connect pgx:\/\/a@h\/db\n\\begin\nSELECT 1;\n\\commit\n$/);
});

test("changes run in one transaction that stops at the first error, so a failure leaves nothing applied", () => {
  const [, args] = queryScript({ id: "c1", url: "pgx://a@h/db", sql: "UPDATE t SET a = 1; DELETE FROM t WHERE id = 2", single: true });
  assert.equal(args.at(-2), "1");
  assert.match(args[1], /ON_ERROR_STOP=1/);
  assert.match(args[1], /\\begin/);
  assert.match(args[1], /\\\\commit/);
  assert.doesNotMatch(args[1], /set -- -1/, "usql -1 does not roll back on failure");
});

test("Keychain items are per connection, under one service name", () => {
  assert.deepEqual(keychainArgs("find", "c1"), ["find-generic-password", "-s", "herdr-db", "-a", "c1", "-w"]);
  assert.deepEqual(keychainArgs("delete", "c1"), ["delete-generic-password", "-s", "herdr-db", "-a", "c1"]);
});

import { spaceKey, upsert, removeConn, validate, newId, colorOf, CONN_COLORS, ENGINE_COLORS } from "../../.config/herdr-app/mods/omarchy-db/store.js";
import { tablesSql, previewSql, quoteIdent } from "../../.config/herdr-app/mods/omarchy-db/schema.js";
import { parseResult } from "../../.config/herdr-app/mods/omarchy-db/result.js";

test("each space keeps its own connections, under its name", () => {
  assert.equal(spaceKey({ name: "frontend-agil" }), "omarchy-db.space.frontend-agil");
  assert.notEqual(spaceKey({ name: "a" }), spaceKey({ name: "b" }));
  const one = upsert([], { id: "x", name: "Shop", engine: "postgres", host: "h" });
  assert.equal(one.length, 1);
  assert.equal(upsert(one, { id: "x", name: "Shop 2", engine: "postgres", host: "h" })[0].name, "Shop 2", "same id: replaced");
  assert.deepEqual(removeConn(one, "x"), []);
  assert.match(newId(), /^db[0-9a-z]{10}$/);
});

test("a connection is checked before it is saved; it never holds a password", () => {
  assert.equal(validate({ name: "", engine: "postgres", host: "h", user: "u" }), "Give it a name");
  assert.equal(validate({ name: "a", engine: "postgres", host: "", user: "u" }), "Host is missing");
  assert.equal(validate({ name: "a", engine: "sqlite", file: "" }), "The database file is missing");
  assert.equal(validate({ name: "a", engine: "postgres", host: "h", user: "u", port: "99999" }), "Port must be 1 to 65535");
  assert.equal(validate({ name: "a", engine: "postgres", host: "h", user: "u", password: "x" }), "internal: a password must not be stored with the connection");
  assert.equal(validate({ name: "a", engine: "mysql", host: "h", user: "u" }), null);
});

test("each engine lists its tables and previews one with its own row limit", () => {
  assert.match(tablesSql("postgres"), /information_schema\.tables/);
  assert.match(tablesSql("oracle"), /all_tables/);
  assert.match(tablesSql("sqlite"), /sqlite_master/);
  assert.equal(previewSql("postgres", "public", "users"), 'SELECT * FROM "public"."users" LIMIT 100');
  assert.equal(previewSql("mysql", "shop", "order items"), "SELECT * FROM `shop`.`order items` LIMIT 100");
  assert.equal(previewSql("sqlserver", "dbo", "Users"), "SELECT TOP 100 * FROM [dbo].[Users]");
  assert.equal(previewSql("oracle", "APP", "USERS"), 'SELECT * FROM "APP"."USERS" FETCH FIRST 100 ROWS ONLY');
  assert.equal(previewSql("sqlite", "", "t"), 'SELECT * FROM "t" LIMIT 100');
  assert.equal(quoteIdent("postgres", 'we"ird'), '"we""ird"');
  assert.equal(quoteIdent("sqlserver", "a]b"), "[a]]b]");
});

test("usql's JSON: rows and columns in order, NULL kept; statements without rows say so", () => {
  const r = parseResult('[{"id":1,"name":"Ana","note":null},{"id":2,"name":"Luis","note":"x"}]\n');
  assert.deepEqual(r.columns, ["id", "name", "note"]);
  assert.deepEqual(r.rows, [[1, "Ana", null], [2, "Luis", "x"]]);
  assert.deepEqual(parseResult("[]\n"), { columns: [], rows: [], note: "No rows" });
  assert.deepEqual(parseResult(""), { columns: [], rows: [], note: "Done" });
  const two = parseResult('[{"a":1}]\n[{"b":2},{"b":3}]\n');
  assert.deepEqual(two.columns, ["b"], "several statements: the last result");
  assert.deepEqual(two.rows, [[2], [3]]);
});

import { withSemicolon } from "../../.config/herdr-app/mods/omarchy-db/connect.js";
test("a statement without its ; still runs", () => {
  assert.equal(withSemicolon("select 1"), "select 1;");
  assert.equal(withSemicolon("select 1;  \n"), "select 1;");
  assert.equal(withSemicolon(""), "");
});

test("each connection shows its engine's icon in a color of its own: chosen from the palette, else its engine's", () => {
  assert.equal(colorOf({ engine: "mysql" }), ENGINE_COLORS.mysql);
  assert.equal(colorOf({ engine: "mysql", color: CONN_COLORS[0] }), CONN_COLORS[0]);
  assert.equal(validate({ name: "a", engine: "mysql", host: "h", user: "u", color: "#49cc90" }), null);
  assert.equal(validate({ name: "a", engine: "mysql", host: "h", user: "u", color: "red; x" }), "Choose a color from the list");
  assert.ok(CONN_COLORS.length >= 6 && CONN_COLORS.every(c => /^#[0-9a-f]{6}$/i.test(c)));
});

test("a production URL opens a read-only session, so even after a COMMIT nothing can write", () => {
  assert.equal(dsn(base, "", 0, true), "pgx://ana@dbhost:5432/shop?default_transaction_read_only=on");
  assert.equal(dsn({ ...base, engine: "mysql", port: 3306 }, "", 0, true), "mysql://ana@dbhost:3306/shop",
    "MySQL older than 5.7.20 and MariaDB refuse transaction_read_only in the URL: it is a statement instead");
  assert.equal(dsn({ engine: "sqlite", file: "/x/app.db" }, "", 0, true), "sqlite:/x/app.db?_query_only=1");
  assert.equal(dsn(base, ""), "pgx://ana@dbhost:5432/shop", "DEV connections are unchanged");
});

test("a MySQL read-only run starts by making the session read-only, which every MySQL and MariaDB understands", () => {
  const out = dryRun(false, true, "SET SESSION TRANSACTION READ ONLY;");
  assert.match(out, /\\begin -read-only\nSET SESSION TRANSACTION READ ONLY;\nSELECT 1;\n\\commit\n$/);
  assert.match(dryRun(false, true), /\\begin -read-only\nSELECT 1;\n/, "no prelude: nothing extra");
});

test("MySQL/MariaDB queries keep the server's own sql_mode (usql switches them to ANSI): one transaction, restored first", () => {
  const dev = { engine: "mysql", production: false }, prod = { engine: "mysql", production: true };
  assert.deepEqual(runPlan(dev), { single: true, readOnly: false, prelude: "SET SESSION sql_mode = @@GLOBAL.sql_mode;" });
  assert.deepEqual(runPlan(prod), { single: false, readOnly: true,
    prelude: "SET SESSION sql_mode = @@GLOBAL.sql_mode; SET SESSION TRANSACTION READ ONLY;" });
  assert.deepEqual(runPlan(dev, true), { single: true, readOnly: false, prelude: "SET SESSION sql_mode = @@GLOBAL.sql_mode;" }, "saving edits");
  assert.deepEqual(runPlan({ engine: "postgres", production: false }), { single: false, readOnly: false, prelude: "" }, "other engines unchanged");
  assert.deepEqual(runPlan({ engine: "postgres", production: true }), { single: false, readOnly: true, prelude: "" });
});
