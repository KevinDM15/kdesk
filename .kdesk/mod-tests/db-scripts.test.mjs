// DB panel: saved SQL scripts per connection (private, on this computer) and cloning a connection.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptFile, scriptsDir, listScriptsArgs, sqlToRun } from "../../.config/herdr-app/mods/omarchy-db/scripts.js";
import { cloneConn } from "../../.config/herdr-app/mods/omarchy-db/store.js";
import { keychainCopy } from "../../.config/herdr-app/mods/omarchy-db/connect.js";

test("a script's name becomes a safe .sql file name; nothing that could leave its folder", () => {
  assert.equal(scriptFile("monthly report"), "monthly report.sql");
  assert.equal(scriptFile("  users.sql "), "users.sql");
  assert.equal(scriptFile("ventas/2026"), null, "no folders");
  assert.equal(scriptFile(".."), null);
  assert.equal(scriptFile(".hidden"), null);
  assert.equal(scriptFile("   "), null);
  assert.equal(scriptFile("a\\b"), null);
});

test("each connection keeps its scripts in its own private folder, outside any repository", () => {
  assert.equal(scriptsDir("/Users/a/.config/herdr-app", "dbx1"), "/Users/a/.config/herdr-app/data/omarchy-db/scripts/dbx1");
  const [cmd, args] = listScriptsArgs("/x/scripts/dbx1");
  assert.equal(cmd, "sh");
  assert.equal(args.at(-1), "/x/scripts/dbx1", "the folder is an argument, never part of the script");
});

test("a clone is a new connection with the same settings, a new id and a name not taken", () => {
  const a = { id: "db1", name: "staging", engine: "mysql", host: "h", user: "u", ssh: "bastion", production: true, hasPassword: true };
  const one = cloneConn([a], a);
  assert.notEqual(one.id, a.id);
  assert.equal(one.name, "staging (copy)");
  assert.deepEqual({ ...one, id: a.id, name: a.name }, a);
  assert.equal(cloneConn([a, { ...a, id: "db2", name: "staging (copy)" }], a).name, "staging (copy 2)");
});

test("cloning copies the password inside the Keychain: it never shows up as an argument", () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-db-kc-"));
  writeFileSync(join(dir, "security"), `#!/bin/sh
case $1 in
  find-generic-password) echo "U2VjcmV0IPCfkY0=";;
  -i) cat >> "${dir}/stdin";;
esac
echo "$*" >> "${dir}/args"
`, { mode: 0o755 });
  const [cmd, args] = keychainCopy("dbOLD", "dbNEW");
  assert.ok(!args.some(a => a.includes("U2VjcmV0")), "no password in the arguments");
  execFileSync(cmd, args, { env: { ...process.env, PATH: `${dir}:/usr/bin:/bin`, TMPDIR: dir } });
  assert.match(readFileSync(join(dir, "stdin"), "utf8"), /^add-generic-password -U -s herdr-db -a dbNEW -w "U2VjcmV0IPCfkY0="\n$/);
  assert.ok(!readFileSync(join(dir, "args"), "utf8").includes("U2VjcmV0"), "security never got it as an argument");
  rmSync(dir, { recursive: true, force: true });
});

test("Cmd/Ctrl+Enter runs the selected lines when there is a selection, else the whole editor", () => {
  const text = "SELECT 1;\nSELECT * FROM users WHERE name = 'Añe 😀';\nSELECT 3;";
  const start = text.indexOf("SELECT * FROM"), end = text.indexOf("SELECT 3") - 1;
  assert.equal(sqlToRun(text, { start, end }), "SELECT * FROM users WHERE name = 'Añe 😀';");
  assert.equal(sqlToRun(text, { start: end, end: start }), "SELECT * FROM users WHERE name = 'Añe 😀';", "a selection made backwards");
  assert.equal(sqlToRun(text, { start: 5, end: 5 }), text, "a plain cursor runs everything");
  assert.equal(sqlToRun(text, { start: 9, end: 10 }), text, "only blank space selected: everything");
  assert.equal(sqlToRun(text, null), text);
});
