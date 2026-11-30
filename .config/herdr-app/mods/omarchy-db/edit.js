// Editing cells in the DB panel, safely. Pure, so it can be tested alone.
//   - Only a result that comes straight from one table (no JOIN, GROUP BY, UNION, DISTINCT, computed columns, ...)
//     with its whole primary key among the columns can be edited (the rest stays read-only, as in DBeaver).
//   - Every change finds its row by the full primary key, with the values it had when it was read.
//   - checkSql counts each touched row first: anything but exactly 1 and nothing is applied.
import { quoteIdent } from "./schema.js";
import { literal } from "./export.js";

const IDENT = '"(?:[^"]|"")+"|`(?:[^`]|``)+`|\\[(?:[^\\]]|\\]\\])+\\]|[A-Za-z_][\\w$#]*';
const FROM = new RegExp(`^select\\s+(?:top\\s+\\d+\\s+)?(.+?)\\s+from\\s+(${IDENT})(?:\\s*\\.\\s*(${IDENT}))?(\\s+[\\s\\S]*)?$`, "i");
const COLREF = `(?:(?:${IDENT})\\s*\\.\\s*)?(?:${IDENT}|\\*)`;
const COLUMNS = new RegExp(`^(?:\\*|${COLREF}(?:\\s*,\\s*${COLREF})*)$`, "i");
const NOT_COLUMNS = /^(?:null|true|false|sysdate|systimestamp|rownum|current_\w+|localtime\w*)$/i;
const ALIAS = new RegExp(`^\\s*(?:(?:as\\s+)?(?:${IDENT}))?\\s*$`, "i");
const unquote = s => (/^"/.test(s) ? s.slice(1, -1).replace(/""/g, '"') : /^`/.test(s) ? s.slice(1, -1).replace(/``/g, "`")
  : /^\[/.test(s) ? s.slice(1, -1).replace(/]]/g, "]") : s);

// { schema, table } when `sql` reads one table as it is; null otherwise.
export function editableTarget(sql) {
  const text = String(sql ?? "").trim().replace(/;\s*$/, "");
  if (!text || text.includes(";")) return null;
  if (/\b(join|union|intersect|except|minus|group\s+by|having|distinct|with)\b/i.test(text)) return null;
  const m = FROM.exec(text);
  if (!m) return null;
  const [, list, first, second, rest = ""] = m;
  if (!COLUMNS.test(list.trim())) return null;
  if (list.split(",").some(c => NOT_COLUMNS.test(c.trim()))) return null;                 // aliases, expressions, literals: not the table's own columns
  const fromPart = rest.split(/\b(?:where|order|limit|fetch|offset|for)\b/i)[0];
  if (!ALIAS.test(fromPart)) return null;                      // another table (a, b), a subquery, anything but an alias
  return second ? { schema: unquote(first), table: unquote(second) } : { schema: "", table: unquote(first) };
}

// Why a result that reads one table still cannot be edited safely, or null.
//   - two columns with one name: usql's JSON keeps only the last, so a value could belong to another column;
//   - a key number beyond 2^53: JavaScript cannot hold it exactly, so the WHERE could point at a neighbouring row.
export function editBlocker({ pk, columns, rows }) {
  if (new Set(columns).size !== columns.length) return "Read-only: two columns have the same name";
  const keys = pk.map(k => columns.indexOf(k));
  if (rows.some(r => keys.some(i => typeof r[i] === "number" && !Number.isSafeInteger(r[i]) && Number.isInteger(r[i])))) {
    return "Read-only: the key has numbers too large to edit safely (cast it to text in the SELECT to see it exactly)";
  }
  return null;
}

const sq = s => `'${String(s).replace(/'/g, "''")}'`;

// One row per key column, in key order.
export function pkSql(engine, schema, table) {
  if (engine === "sqlite") return `SELECT name AS column_name FROM pragma_table_info(${sq(table)}) WHERE pk > 0 ORDER BY pk`;
  if (engine === "oracle") {
    return "SELECT cols.column_name FROM all_constraints cons JOIN all_cons_columns cols ON cons.constraint_name = cols.constraint_name"
      + ` AND cons.owner = cols.owner WHERE cons.constraint_type = 'P' AND cons.table_name = ${sq(table)}`
      + ` AND cons.owner = ${schema ? sq(schema) : "USER"} ORDER BY cols.position`;
  }
  const here = schema ? sq(schema) : engine === "mysql" ? "DATABASE()" : engine === "sqlserver" ? "SCHEMA_NAME()" : "current_schema()";
  return "SELECT kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu"
    + " ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema AND tc.table_name = kcu.table_name"
    + ` WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_name = ${sq(table)} AND tc.table_schema = ${here} ORDER BY kcu.ordinal_position`;
}

// What was typed, as a number where the column held a number; null stays null.
export function typed(value, original) {
  if (value === null || value === undefined) return null;
  if (typeof original === "number" && /^\s*-?\d+(\.\d+)?([eE][-+]?\d+)?\s*$/.test(value)) return Number(value);
  return value;
}

const tableRef = (engine, t) => (t.schema ? `${quoteIdent(engine, t.schema)}.${quoteIdent(engine, t.table)}` : quoteIdent(engine, t.table));

function whereOf({ engine, pk, columns }, row) {
  return pk.map(name => {
    const v = row[columns.indexOf(name)];
    return v === null || v === undefined ? `${quoteIdent(engine, name)} IS NULL` : `${quoteIdent(engine, name)} = ${literal(v, engine)}`;
  }).join(" AND ");
}

const byNumber = obj => Object.keys(obj).map(Number).sort((a, b) => a - b);

// edits: { row: { column: value } }; deletes: [row]; inserts: [{ column: value }]. Row and column are indexes into
// `rows` and `columns` as read. Updates first, then deletes, then inserts.
export function changeStatements(s) {
  const { engine, target, columns, rows, edits = {}, deletes = [], inserts = [] } = s;
  const ref = tableRef(engine, target), q = c => quoteIdent(engine, columns[c]);
  const out = [];
  for (const r of byNumber(edits)) {
    const set = byNumber(edits[r]).map(c => `${q(c)} = ${literal(typed(edits[r][c], rows[r][c]), engine)}`);
    if (set.length) out.push(`UPDATE ${ref} SET ${set.join(", ")} WHERE ${whereOf(s, rows[r])}`);
  }
  for (const r of [...deletes].sort((a, b) => a - b)) out.push(`DELETE FROM ${ref} WHERE ${whereOf(s, rows[r])}`);
  for (const ins of inserts) {
    const cols = byNumber(ins);
    if (cols.length) out.push(`INSERT INTO ${ref} (${cols.map(q).join(", ")}) VALUES (${cols.map(c => literal(ins[c], engine)).join(", ")})`);
  }
  return out;
}

// One query counting every row an UPDATE or DELETE will touch (columns r0, r1, ... in the order of `touched`).
export const touchedRows = ({ edits = {}, deletes = [] }) => [...new Set([...byNumber(edits), ...deletes])].sort((a, b) => a - b);

export function checkSql(s) {
  const rows = touchedRows(s);
  if (!rows.length) return null;
  const ref = tableRef(s.engine, s.target);
  const parts = rows.map((r, i) => `(SELECT COUNT(*) FROM ${ref} WHERE ${whereOf(s, s.rows[r])}) AS r${i}`);
  return `SELECT ${parts.join(", ")}${s.engine === "oracle" ? " FROM DUAL" : ""}`;
}
