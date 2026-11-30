// DB panel: exporting a result.
import test from "node:test";
import assert from "node:assert/strict";
import { exportAs, FORMATS } from "../../.config/herdr-app/mods/omarchy-db/export.js";

const cols = ["id", "name", "note"];
const rows = [[1, "Ana, \"la\" jefa", null], [2, "Luis\nRuiz", "x|y"]];

test("CSV quotes what needs it; NULL is empty", () => {
  assert.equal(exportAs("csv", { columns: cols, rows }), 'id,name,note\n1,"Ana, ""la"" jefa",\n2,"Luis\nRuiz",x|y\n');
});

test("JSON keeps types and null", () => {
  assert.deepEqual(JSON.parse(exportAs("json", { columns: cols, rows })), [{ id: 1, name: 'Ana, "la" jefa', note: null }, { id: 2, name: "Luis\nRuiz", note: "x|y" }]);
});

test("SQL INSERTs for the engine, strings escaped", () => {
  assert.equal(exportAs("sql", { columns: cols, rows: rows.slice(0, 1), table: "people", engine: "mysql" }),
    "INSERT INTO `people` (`id`, `name`, `note`) VALUES (1, 'Ana, \"la\" jefa', NULL);\n");
  assert.equal(exportAs("sql", { columns: ["a"], rows: [["it's"]], table: "t", engine: "postgres" }), `INSERT INTO "t" ("a") VALUES ('it''s');\n`);
});

test("Markdown escapes pipes and line breaks; text is aligned", () => {
  assert.equal(exportAs("markdown", { columns: cols, rows }),
    "| id | name | note |\n| --- | --- | --- |\n| 1 | Ana, \"la\" jefa | NULL |\n| 2 | Luis<br>Ruiz | x\\|y |\n");
  const text = exportAs("text", { columns: ["id", "name"], rows: [[1, "Ana"], [22, null]] }).split("\n");
  assert.equal(text[0], "id | name");
  assert.equal(text[1], "---+-----");
  assert.equal(text[3], "22 | NULL");
});

test("the formats offered", () => {
  assert.deepEqual(Object.keys(FORMATS), ["csv", "json", "sql", "markdown", "text"]);
});
