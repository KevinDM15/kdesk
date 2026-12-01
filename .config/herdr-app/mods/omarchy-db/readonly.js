// Production connections are read-only, always: only DEV connections can change data. Pure, so it can be tested alone.
// Three layers, so one that is fooled is not the last word:
//   1. The session itself is read-only: PostgreSQL default_transaction_read_only and SQLite _query_only in the URL
//      (connect.js dsn(..., readOnly)), MySQL a SET SESSION TRANSACTION READ ONLY run first (readOnlyPrelude; every
//      MySQL from 5.6.5 and MariaDB from 10.0 know it). Every transaction stays read-only, even after a COMMIT.
//   2. On PostgreSQL and MySQL the query also runs inside \begin -read-only (connect.js queryScript, readOnly).
//   3. This filter, the only layer on SQL Server and Oracle: every statement must start like a read, and nothing in it
//      may write, lock or run a side-effect function. Anything the filter cannot read for sure is refused: a backslash
//      (usql's own commands, such as \! for a shell, start with one), a /* */ comment (PostgreSQL and SQL Server nest
//      them, MySQL runs /*! ... */), an unterminated string.

const STARTS = new Set(["SELECT", "WITH", "SHOW", "DESCRIBE", "DESC", "EXPLAIN", "VALUES", "TABLE"]);
const WRITES = new Set(["INSERT", "UPDATE", "DELETE", "MERGE", "UPSERT", "REPLACE", "CREATE", "ALTER", "DROP", "TRUNCATE",
  "RENAME", "GRANT", "REVOKE", "CALL", "EXEC", "EXECUTE", "DO", "COPY", "LOAD", "LOCK", "SET", "INTO", "ANALYZE", "ANALYSE",
  "VACUUM", "REINDEX", "CLUSTER", "REFRESH", "COMMENT", "IMPORT", "HANDLER", "OPENQUERY", "OPENROWSET", "OPENDATASOURCE",
  "NEXTVAL", "SETVAL", "PRAGMA", "BEGIN", "COMMIT", "ROLLBACK", "SAVEPOINT", "PREPARE", "DEALLOCATE", "LISTEN", "NOTIFY",
  // functions with side effects
  "SET_CONFIG", "PG_TERMINATE_BACKEND", "PG_CANCEL_BACKEND", "PG_RELOAD_CONF", "PG_ROTATE_LOGFILE", "PG_SLEEP",
  "GET_LOCK", "RELEASE_LOCK", "RELEASE_ALL_LOCKS", "SLEEP", "BENCHMARK"]);
const WRITE_PREFIXES = ["PG_ADVISORY", "LO_", "DBLINK", "XP_", "SP_", "DBMS_", "UTL_"];
// T-SQL needs no ";" between statements, so on SQL Server these verbs are refused wherever they appear.
const TSQL = new Set(["RESTORE", "KILL", "DENY", "DBCC", "SHUTDOWN", "BACKUP", "DISABLE", "ENABLE", "RECONFIGURE",
  "CHECKPOINT", "WAITFOR", "DECLARE", "GOTO", "RAISERROR", "THROW", "USE", "GO", "BULK", "WRITETEXT", "UPDATETEXT",
  "RECEIVE", "SEND", "UPDLOCK", "XLOCK", "TABLOCK", "TABLOCKX", "HOLDLOCK"]);
// Words that write only when they open a statement (REPLACE() is also a string function).
const ONLY_AT_START = new Set(["REPLACE", "DESC", "TABLE"]);
const NAME_CHAR = /[A-Za-z0-9_$]/;

// The SQL with its strings, quoted names and line comments blanked out, as each engine reads them; or { error }.
function codeOnly(sql, engine) {
  const s = String(sql ?? ""), n = s.length;
  if (s.includes("\\")) return { error: "A backslash" };
  let out = "", i = 0;
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === "/" && d === "*") return { error: "A /* */ comment" };
    // A line comment: MySQL wants a space after its "--" (else "--1" is minus minus 1, still code).
    const dashes = c === "-" && d === "-" && (engine !== "mysql" || i + 2 >= n || /\s/.test(s[i + 2]));
    if (dashes || c === "#" && engine === "mysql") { const e = s.indexOf("\n", i); i = e < 0 ? n : e; out += " "; continue; }
    // A PostgreSQL dollar quote, unless the $ belongs to a name (a$b$) or is a parameter ($1).
    if (c === "$" && engine === "postgres" && !(i > 0 && NAME_CHAR.test(s[i - 1]))) {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(s.slice(i));
      if (m) { const e = s.indexOf(m[0], i + m[0].length); if (e < 0) return { error: "An unterminated string" }; i = e + m[0].length; out += " ''"; continue; }
    }
    const backtick = engine === "mysql" || engine === "sqlite", brackets = engine === "sqlserver" || engine === "sqlite";
    const close = c === "'" ? "'" : c === '"' ? '"' : c === "`" && backtick ? "`" : c === "[" && brackets ? "]" : null;
    if (close) {
      let j = i + 1;
      for (;;) {
        if (j >= n) return { error: close === "'" ? "An unterminated string" : "An unterminated name" };
        if (s[j] === close) { if (s[j + 1] === close) { j += 2; continue; } break; }
        j++;
      }
      // A quoted name called as a function ("dblink_exec"(...)) is checked like any other word: it keeps its name.
      const called = close !== "'" && /^\s*\(/.test(s.slice(j + 1));
      out += close === "'" ? " ''" : called ? ` ${s.slice(i + 1, j).replace(/[^A-Za-z0-9_$]/g, "_") || "x"} ` : " x";
      i = j + 1;
      continue;
    }
    out += c; i++;
  }
  return { code: out };
}

// null when `sql` only reads; else the word (or the reason) that makes it unsafe for production.
export function writeReason(sql, engine = "postgres") {
  const r = codeOnly(sql, engine);
  if (r.error) return r.error;
  for (const stmt of r.code.split(";")) {
    const words = (stmt.match(/[A-Za-z_][A-Za-z0-9_$]*/g) ?? []).map(w => w.toUpperCase());
    if (!words.length) continue;
    if (!STARTS.has(words[0])) return words[0];
    for (let k = 1; k < words.length; k++) {
      const w = words[k];
      if (WRITES.has(w) && !ONLY_AT_START.has(w)) return w;
      if (WRITE_PREFIXES.some(p => w.startsWith(p))) return w;
      if (engine === "sqlserver" && TSQL.has(w)) return w;
      if (w === "SHARE" && words[k - 1] === "FOR") return w;
    }
  }
  return null;
}

// The message that stops a query on a production connection, or null when it may run. `single`: saving edited rows.
export function productionGuard(c, sql, single = false) {
  if (!c?.production) return null;
  const why = single ? "saving changes" : writeReason(sql, c.engine);
  return why ? `Production is read-only: ${why} is not allowed. Only DEV connections can change data.` : null;
}

// The statement that makes a production session read-only before the query, where the URL cannot (MySQL).
export const readOnlyPrelude = c => (c?.production && c.engine === "mysql" ? "SET SESSION TRANSACTION READ ONLY;" : "");

// Whether a production query also runs inside a read-only transaction (the engines whose driver supports it).
export const readOnlyTx = c => Boolean(c?.production) && (c.engine === "postgres" || c.engine === "mysql");
