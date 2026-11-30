// What usql -J printed: one JSON array per statement that returns rows. The panel shows the last one.
// Pure, so it can be tested alone.
export function parseResult(stdout) {
  const text = String(stdout ?? "").trim();
  if (!text) return { columns: [], rows: [], note: "Done" };
  const starts = [...text.matchAll(/(^|\n)\[/g)].map(m => m.index + m[1].length);
  for (let i = starts.length - 1; i >= 0; i--) {
    try {
      const data = JSON.parse(text.slice(starts[i]).split(/\n(?=\[)/)[0]);
      if (!Array.isArray(data)) continue;
      if (!data.length) return { columns: [], rows: [], note: "No rows" };
      const columns = Object.keys(data[0]);
      return { columns, rows: data.map(row => columns.map(c => (c in row ? row[c] : null))) };
    } catch { /* not this one */ }
  }
  return { columns: [], rows: [], note: text.split("\n").pop() };
}
