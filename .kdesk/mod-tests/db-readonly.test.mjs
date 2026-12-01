// DB panel: production connections never change data. Only SELECT-like statements pass, and on PostgreSQL/MySQL they
// also run inside a read-only transaction, so the database itself refuses a write the filter missed.
import test from "node:test";
import assert from "node:assert/strict";
import { writeReason, productionGuard, readOnlyTx, readOnlyPrelude } from "../../.config/herdr-app/mods/omarchy-db/readonly.js";

test("reading is allowed: SELECT, WITH, SHOW, DESCRIBE, EXPLAIN, and words that only look like writes", () => {
  for (const sql of [
    "SELECT * FROM users", "select id, updated_at, update_count from t where x = 1;", "  -- note\nSELECT 1",
    "WITH a AS (SELECT 1) SELECT * FROM a", "SHOW TABLES", "DESCRIBE users", "DESC users", "EXPLAIN SELECT * FROM t",
    "SELECT 'insert into x; drop index y' AS s", "SELECT \"update\" FROM t",
    "SELECT REPLACE(name, 'a', 'b') FROM t", "SELECT 1; SELECT 2", "SELECT $$ drop index x $$",
    "VALUES (1), (2)",
  ]) assert.equal(writeReason(sql), null, sql);
  assert.equal(writeReason("SELECT 1 # update\n", "mysql"), null, "# starts a comment in MySQL");
  assert.equal(writeReason("SELECT `delete`, [x] FROM t", "mysql"), null);
  assert.equal(writeReason("SELECT [delete] FROM t", "sqlserver"), null, "[...] names a column in SQL Server");
});

test("each engine's own quoting decides what is hidden: never a write the database would still run", () => {
  assert.equal(writeReason("SELECT 1 #2; DELETE FROM t WHERE id = 1", "postgres"), "DELETE", "# is an operator in PostgreSQL, not a comment");
  assert.equal(writeReason("SELECT $$ x $$; DELETE FROM t WHERE id = 1", "mysql"), "DELETE", "$$ only quotes in PostgreSQL");
  assert.equal(writeReason("SELECT 1 `; DELETE FROM t WHERE id = 1; `", "postgres"), "DELETE", "` only quotes in MySQL and SQLite");
  assert.equal(writeReason("SELECT 1 [; DELETE FROM t WHERE id = 1; ]", "mysql"), "DELETE", "[ ] only quote in SQL Server and SQLite");
  assert.equal(writeReason("SELECT 'a\\'; DELETE FROM t WHERE id = 1 --'", "mysql"), "A backslash", "a backslash in a string is refused");
  assert.equal(writeReason("SELECT 'C:\\temp'", "postgres"), "A backslash");
  assert.equal(writeReason("SELECT 'unterminated", "postgres"), "An unterminated string");
});

// Each of these got past the first version of the filter (independent verifier); all of them must be refused now.
test("usql commands, block comments, $ in names, T-SQL without ; and side-effect functions are refused", () => {
  const cases = [
    ['SELECT 1 \\! usql "postgres://h/db" -c "DELETE FROM vt WHERE id=3"', "postgres", "A backslash"],
    ["SELECT 'DELETE FROM vt WHERE id=1' \\gexec", "sqlite", "A backslash"],
    ["SELECT 1 \\i other.sql", "mysql", "A backslash"],
    ["SELECT 1 /* /* */ ' */; COMMIT; DELETE FROM vt WHERE id=2; -- '", "postgres", "A /* */ comment"],
    ["SELECT 1; /*!COMMIT*/; /*!DELETE FROM vt WHERE id=2*/", "mysql", "A /* */ comment"],
    ["/* note */ SELECT 1", "postgres", "A /* */ comment"],
    ["SELECT 1 AS a$b$; COMMIT; DELETE FROM vt WHERE id=2; SELECT 1 AS c$b$", "postgres", "COMMIT"],
    ["SELECT 1 --1; DELETE FROM vt WHERE id = 1", "mysql", "DELETE"],
    ["SELECT 1 RESTORE DATABASE prod FROM DISK='x' WITH REPLACE", "sqlserver", "RESTORE"],
    ["SELECT 1 KILL 53", "sqlserver", "KILL"],
    ["SELECT 1 DBCC CHECKDB", "sqlserver", "DBCC"],
    ["SELECT * FROM t WITH (UPDLOCK)", "sqlserver", "UPDLOCK"],
    ["SELECT pg_terminate_backend(1)", "postgres", "PG_TERMINATE_BACKEND"],
    ["SELECT set_config('a.b', '1', false)", "postgres", "SET_CONFIG"],
    ["SELECT pg_advisory_lock(1)", "postgres", "PG_ADVISORY_LOCK"],
    ["SELECT GET_LOCK('a', 1)", "mysql", "GET_LOCK"],
    ["SELECT * FROM dblink('x', 'y') AS t(a int)", "postgres", "DBLINK"],
    ["EXEC xp_cmdshell 'dir'", "sqlserver", "EXEC"],
    // a function called through a quoted name (dblink writes through a session of its own)
    ["SELECT \"dblink_exec\"('host=h', 'UPDATE vt SET n = 1')", "postgres", "DBLINK_EXEC"],
    ["SELECT \"public\".\"set_config\" ('a.b', '1', false)", "postgres", "SET_CONFIG"],
    ["SELECT `GET_LOCK`('k', 0)", "mysql", "GET_LOCK"],
    ["SELECT [xp_cmdshell]('dir')", "sqlserver", "XP_CMDSHELL"],
  ];
  for (const [sql, engine, why] of cases) assert.equal(writeReason(sql, engine), why, `${engine}: ${sql}`);
  assert.equal(writeReason("-- monthly report\nSELECT 1", "mysql"), null, "a -- comment (with its space) is fine");
  assert.equal(writeReason("SELECT 1 AS total$, $1::int", "postgres"), null, "$ inside a name or a parameter is not a quote");
  assert.equal(writeReason("SELECT * FROM t ORDER BY id OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY", "sqlserver"), null);
});

test("anything that could change data or lock it is refused, with the word that did it", () => {
  const cases = {
    "INSERT INTO t VALUES (1)": "INSERT", "update t set a = 1": "UPDATE", "DELETE FROM t WHERE id = 1": "DELETE", "MERGE INTO t USING s ON 1=1": "MERGE",
    "REPLACE INTO t VALUES (1)": "REPLACE", "CREATE INDEX i ON t (a)": "CREATE", "ALTER INDEX i RENAME TO j": "ALTER", "DROP INDEX i": "DROP",
    "TRUNCATE t": "TRUNCATE", "GRANT ALL ON t TO u": "GRANT", "CALL p()": "CALL", "EXEC sp_who": "EXEC", "SET x = 1": "SET",
    "WITH d AS (DELETE FROM t WHERE id = 1 RETURNING *) SELECT * FROM d": "DELETE", "SELECT * INTO backup FROM t": "INTO",
    "SELECT * FROM t FOR UPDATE": "UPDATE", "SELECT * FROM t FOR SHARE": "SHARE", "EXPLAIN ANALYZE SELECT * FROM t": "ANALYZE",
    "SELECT 1; DELETE FROM t WHERE id = 1": "DELETE", "BEGIN; UPDATE t SET a = 1; COMMIT": "BEGIN",
    "DO $$ BEGIN DELETE FROM t WHERE id = 1; END $$": "DO",
    "LOCK TABLE t": "LOCK", "SELECT * FROM OPENQUERY(srv, 'x')": "OPENQUERY", "PRAGMA journal_mode = WAL": "PRAGMA",
    "COPY t FROM '/tmp/x'": "COPY", "LOAD DATA INFILE 'x' INTO TABLE t": "LOAD",
  };
  for (const [sql, word] of Object.entries(cases)) assert.equal(writeReason(sql), word, sql);
});

test("production: reads pass, writes and saving edits are refused with a clear message; DEV is untouched", () => {
  const prod = { engine: "mysql", production: true }, dev = { engine: "mysql", production: false };
  assert.equal(productionGuard(prod, "SELECT * FROM t"), null);
  assert.match(productionGuard(prod, "UPDATE t SET a = 1"), /^Production is read-only: UPDATE is not allowed\. Only DEV connections can change data\.$/);
  assert.match(productionGuard(prod, "SELECT 1", true), /Production is read-only/);
  assert.equal(productionGuard(dev, "UPDATE t SET a = 1"), null);
  assert.equal(productionGuard(dev, "DROP INDEX i", true), null);
});

test("on PostgreSQL and MySQL a production query also runs in a read-only transaction", () => {
  assert.equal(readOnlyTx({ engine: "postgres", production: true }), true);
  assert.equal(readOnlyTx({ engine: "mysql", production: true }), true);
  assert.equal(readOnlyTx({ engine: "sqlserver", production: true }), false);
  assert.equal(readOnlyTx({ engine: "mysql", production: false }), false);
});

test("only MySQL needs a statement to make its session read-only (the others take it in the URL)", () => {
  assert.equal(readOnlyPrelude({ engine: "mysql", production: true }), "SET SESSION TRANSACTION READ ONLY;");
  assert.equal(readOnlyPrelude({ engine: "postgres", production: true }), "");
  assert.equal(readOnlyPrelude({ engine: "mysql", production: false }), "");
});
