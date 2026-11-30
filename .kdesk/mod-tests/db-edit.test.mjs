// DB panel: editing cells safely. Only one table with a primary key; every change aimed at one row by its full key.
import test from "node:test";
import assert from "node:assert/strict";
import { editableTarget, pkSql, changeStatements, checkSql, typed, editBlocker } from "../../.config/herdr-app/mods/omarchy-db/edit.js";

test("which results can be edited: one plain table", () => {
  assert.deepEqual(editableTarget("SELECT * FROM customers ORDER BY id"), { schema: "", table: "customers" });
  assert.deepEqual(editableTarget('select id, name from "public"."order items" where id > 3 limit 5;'), { schema: "public", table: "order items" });
  assert.deepEqual(editableTarget("SELECT * FROM shop.`order items` LIMIT 100"), { schema: "shop", table: "order items" });
  assert.deepEqual(editableTarget("SELECT TOP 100 * FROM [dbo].[Users]"), { schema: "dbo", table: "Users" });
  assert.deepEqual(editableTarget('SELECT * FROM "APP"."USERS" FETCH FIRST 100 ROWS ONLY'), { schema: "APP", table: "USERS" });
  for (const sql of ["SELECT * FROM a JOIN b ON a.id = b.a", "SELECT * FROM a, b", "SELECT city, count(*) FROM c GROUP BY city",
    "SELECT * FROM a UNION SELECT * FROM b", "SELECT DISTINCT city FROM c", "SELECT * FROM (SELECT * FROM c) x",
    "WITH x AS (SELECT 1) SELECT * FROM x", "UPDATE c SET a = 1", "SELECT * FROM a; SELECT * FROM b", "SELECT 1"]) {
    assert.equal(editableTarget(sql), null, sql);
  }
});

test("each engine is asked for the table's primary key", () => {
  assert.match(pkSql("postgres", "public", "customers"), /PRIMARY KEY/);
  assert.match(pkSql("postgres", "public", "customers"), /'customers'/);
  assert.match(pkSql("mysql", "", "o'k"), /'o''k'/);
  assert.match(pkSql("oracle", "APP", "USERS"), /all_cons_columns/);
  assert.match(pkSql("sqlite", "", "t"), /pragma_table_info\('t'\)/);
  assert.match(pkSql("sqlserver", "dbo", "Users"), /PRIMARY KEY/);
});

const base = { engine: "postgres", target: { schema: "public", table: "customers" }, pk: ["id"], columns: ["id", "name", "credit", "email"],
  rows: [[1, "Ana", 10.5, "a@x"], [2, "Luis", 3, null]] };

test("an edited cell is one UPDATE aimed at its row's key; typed values keep their kind", () => {
  const sql = changeStatements({ ...base, edits: { 0: { 1: "Ana María", 2: "12" }, 1: { 3: null } }, deletes: [], inserts: [] });
  assert.deepEqual(sql, [
    `UPDATE "public"."customers" SET "name" = 'Ana María', "credit" = 12 WHERE "id" = 1`,
    `UPDATE "public"."customers" SET "email" = NULL WHERE "id" = 2`,
  ]);
});

test("deleted and new rows; quotes inside values are escaped", () => {
  const sql = changeStatements({ ...base, engine: "mysql", target: { schema: "", table: "customers" }, edits: {}, deletes: [1],
    inserts: [{ 1: "O'Neil", 2: "7" }] });
  assert.deepEqual(sql, ["DELETE FROM `customers` WHERE `id` = 2", "INSERT INTO `customers` (`name`, `credit`) VALUES ('O''Neil', '7')"]);
});

test("a key that is edited still finds its row by the old value; a composite key uses every part", () => {
  const sql = changeStatements({ ...base, pk: ["id", "email"], edits: { 0: { 0: "9" } }, deletes: [], inserts: [] });
  assert.deepEqual(sql, [`UPDATE "public"."customers" SET "id" = 9 WHERE "id" = 1 AND "email" = 'a@x'`]);
  const nullKey = changeStatements({ ...base, pk: ["email"], edits: { 1: { 1: "x" } }, deletes: [], inserts: [] });
  assert.deepEqual(nullKey, [`UPDATE "public"."customers" SET "name" = 'x' WHERE "email" IS NULL`]);
});

test("before applying, every touched row is counted in one query: each must be exactly 1", () => {
  const sql = checkSql({ ...base, edits: { 0: { 1: "x" } }, deletes: [1], inserts: [] });
  assert.equal(sql, `SELECT (SELECT COUNT(*) FROM "public"."customers" WHERE "id" = 1) AS r0, (SELECT COUNT(*) FROM "public"."customers" WHERE "id" = 2) AS r1`);
  assert.match(checkSql({ ...base, engine: "oracle", edits: { 0: { 1: "x" } }, deletes: [], inserts: [] }), /FROM DUAL$/);
  assert.equal(checkSql({ ...base, edits: {}, deletes: [], inserts: [{ 1: "x" }] }), null, "only new rows: nothing to count");
});

test("what the person typed becomes a number only where the column held numbers", () => {
  assert.equal(typed("12", 10.5), 12);
  assert.equal(typed("12", "10"), "12");
  assert.equal(typed("abc", 3), "abc");
  assert.equal(typed(null, 3), null);
});

// Found by the independent verifier: each of these changed the wrong row, applied part of a batch, or injected SQL.
test("aliases, expressions and comma joins with aliases stay read-only", () => {
  for (const sql of ["select * from a x, b y where x.cid = y.id", "SELECT * FROM a AS x, b", "select cid as id, name from a",
    "select cid id, name from a", "select price*2 as price from t", "select a || b from t", "select x::int from t",
    "select case when a then 1 else 2 end from t", "select id, 'x' from t", "select id, 2 from t"]) {
    assert.equal(editableTarget(sql), null, sql);
  }
  assert.deepEqual(editableTarget('select t.id, "name", `credit` from t where id > 1'), { schema: "", table: "t" });
  assert.deepEqual(editableTarget("select * from t x where x.id = 1"), { schema: "", table: "t" });
});

test("a result that cannot be edited safely says why: repeated columns, keys too big to read exactly", () => {
  const ok = { pk: ["id"], columns: ["id", "name"], rows: [[1, "a"], [2, "b"]] };
  assert.equal(editBlocker(ok), null);
  assert.match(editBlocker({ ...ok, columns: ["id", "id"] }), /same name/);
  assert.match(editBlocker({ ...ok, rows: [[9007199254740992, "even"]] }), /too large/);
  assert.equal(editBlocker({ ...ok, rows: [["9007199254740993", "odd"]] }), null, "a key read as text is exact");
});

test("a backslash in a value is written so each engine and usql read the same text", () => {
  const spec = v => ({ ...base, edits: { 0: { 1: v } }, deletes: [], inserts: [] });
  const one = (engine, v) => changeStatements({ ...spec(v), engine })[0].match(/SET .+? = ([\s\S]+) WHERE/)[1];
  assert.equal(one("mysql", "a\\b"), "'a\\\\b'");
  assert.equal(one("mysql", "\\"), "'\\\\'");
  assert.equal(one("postgres", "C:\\new\\"), "E'C:\\\\new\\\\'");
  assert.equal(one("postgres", "a\\'\n\\! touch x"), "E'a\\\\''\n\\\\! touch x'");
  assert.equal(one("sqlserver", "a\\b"), "N'a' + NCHAR(92) + N'b'");
  assert.equal(one("oracle", "a\\b"), "'a' || CHR(92) || 'b'");
  assert.equal(one("sqlite", "a\\b"), "'a' || char(92) || 'b'");
  assert.equal(one("postgres", "it's"), "'it''s'", "values without a backslash keep the plain form");
  assert.equal(one("sqlserver", "ñ"), "N'ñ'", "SQL Server text keeps its Unicode");
});
