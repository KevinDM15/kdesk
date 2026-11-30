// Exporting a result: CSV, JSON, SQL INSERTs, Markdown, plain text. Pure, so it can be tested alone.
import { quoteIdent } from "./schema.js";

export const FORMATS = { csv: "CSV", json: "JSON", sql: "SQL INSERT", markdown: "Markdown", text: "Text" };
export const EXTENSIONS = { csv: "csv", json: "json", sql: "sql", markdown: "md", text: "txt" };

const str = v => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

// A SQL literal for `engine`: NULL, a number as it is, anything else a quoted string ('' inside). A backslash is the
// tricky part: usql reads \' inside a string as an escape, and so does MySQL, while the others keep it as it is. So
// MySQL gets it doubled, PostgreSQL an E'' string with it doubled, and the rest build it with their char function,
// so the text never holds a backslash usql could misread (a stray quote there would end the string early).
export function literal(v, engine = "postgres") {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (typeof v === "boolean") return engine === "sqlserver" || engine === "oracle" ? (v ? "1" : "0") : v ? "TRUE" : "FALSE";
  const s = str(v).replace(/'/g, "''"), n = engine === "sqlserver" ? "N" : "";
  if (!s.includes("\\")) return `${n}'${s}'`;
  if (engine === "mysql") return `'${s.replace(/\\/g, "\\\\")}'`;
  if (engine === "postgres") return `E'${s.replace(/\\/g, "\\\\")}'`;
  const [join, ch] = engine === "sqlserver" ? [" + ", "NCHAR(92)"] : engine === "oracle" ? [" || ", "CHR(92)"] : [" || ", "char(92)"];
  return s.split("\\").map(p => `${n}'${p}'`).join(`${join}${ch}${join}`);
}

const csvCell = v => { const s = str(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function exportAs(format, { columns, rows, table = "result", engine = "postgres" }) {
  if (format === "csv") return [columns, ...rows].map(r => r.map(csvCell).join(",")).join("\n") + "\n";
  if (format === "json") return JSON.stringify(rows.map(r => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? null]))), null, 2) + "\n";
  if (format === "sql") {
    const into = `INSERT INTO ${quoteIdent(engine, table)} (${columns.map(c => quoteIdent(engine, c)).join(", ")}) VALUES `;
    return rows.map(r => `${into}(${r.map(v => literal(v, engine)).join(", ")});`).join("\n") + "\n";
  }
  if (format === "markdown") {
    const cell = v => (v === null || v === undefined ? "NULL" : str(v).replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>"));
    return [`| ${columns.join(" | ")} |`, `| ${columns.map(() => "---").join(" | ")} |`, ...rows.map(r => `| ${r.map(cell).join(" | ")} |`)].join("\n") + "\n";
  }
  const cells = [columns, ...rows.map(r => r.map(v => (v === null || v === undefined ? "NULL" : str(v).replace(/\r?\n/g, " "))))];
  const widths = columns.map((_, i) => Math.max(...cells.map(r => r[i].length)));
  const line = r => r.map((v, i) => v.padEnd(widths[i])).join(" | ").trimEnd();
  return [line(cells[0]), widths.map(w => "-".repeat(w)).join("-+-"), ...cells.slice(1).map(line)].join("\n") + "\n";
}
