// What each engine needs to list its tables and preview one. Pure, so it can be tested alone.

export function quoteIdent(engine, name) {
  const s = String(name);
  if (engine === "mysql") return `\`${s.replace(/`/g, "``")}\``;
  if (engine === "sqlserver") return `[${s.replace(/]/g, "]]")}]`;
  return `"${s.replace(/"/g, '""')}"`;
}

// Rows: schema, name (sqlite: only name). System schemas left out.
export function tablesSql(engine) {
  if (engine === "oracle") return "SELECT owner AS table_schema, table_name FROM all_tables WHERE owner = USER ORDER BY table_name";
  if (engine === "sqlite") return "SELECT '' AS table_schema, name AS table_name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name";
  const skip = engine === "postgres" ? "('pg_catalog', 'information_schema')"
    : engine === "mysql" ? "('mysql', 'information_schema', 'performance_schema', 'sys')" : "('INFORMATION_SCHEMA', 'sys')";
  const here = engine === "mysql" ? " AND table_schema = DATABASE()" : "";
  return `SELECT table_schema, table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ${skip}${here} ORDER BY table_schema, table_name`;
}

export function previewSql(engine, schema, table, limit = 100) {
  const name = schema ? `${quoteIdent(engine, schema)}.${quoteIdent(engine, table)}` : quoteIdent(engine, table);
  if (engine === "sqlserver") return `SELECT TOP ${limit} * FROM ${name}`;
  if (engine === "oracle") return `SELECT * FROM ${name} FETCH FIRST ${limit} ROWS ONLY`;
  return `SELECT * FROM ${name} LIMIT ${limit}`;
}
