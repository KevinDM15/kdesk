// Saved SQL scripts of the DB panel: plain .sql files, one private folder per connection, on this computer only
// (under Herdr's own data folder, never in a repository). Pure, so it can be tested alone.

// "monthly report" -> "monthly report.sql"; null when the name could leave its folder or is empty.
export function scriptFile(name) {
  const n = String(name ?? "").trim().replace(/\.sql$/i, "").trim();
  if (!n || n.startsWith(".") || /[\/\\\x00-\x1f]/.test(n)) return null;
  return `${n}.sql`;
}

export const scriptsDir = (appHome, connId) => `${appHome}/data/omarchy-db/scripts/${connId}`;

// The connection's .sql files, one per line, newest first (an empty answer when the folder does not exist yet).
export const listScriptsArgs = dir => ["sh", ["-c", 'cd "$1" 2>/dev/null || exit 0; ls -t -- *.sql 2>/dev/null; exit 0', "sh", dir]];

// What Run (and Cmd/Ctrl+Enter) executes: the selected text when something other than blank space is selected,
// else the whole editor. `range` is the editor's selection in UTF-16 offsets, the same units as JavaScript strings.
export function sqlToRun(text, range) {
  if (!range || range.start === range.end) return text;
  const picked = text.slice(Math.min(range.start, range.end), Math.max(range.start, range.end));
  return picked.trim() ? picked.trim() : text;
}
