// Search INSIDE files for the Files panel: the shell command and the reading of its output (pure, no Herdr calls).
// The text is taken literally (not a regex), case-insensitive. In a git repo it searches tracked and untracked files
// that are not ignored; elsewhere, files up to 5 folders deep and 2 MB. Binary files are skipped.
// A new module in the folder, so a mod update does not overwrite it.
export const MAX_FILES = 100;
export const MIN_CHARS = 2;
const SHOWN = 3;      // matching lines listed per file
const COUNTED = 50;   // matching lines counted per file

// Arguments: $1 the folder, $2 the text. Each output line is path:line:text (text cut at 200 bytes); a lone \001
// means there are more matching files than MAX_FILES.
export const GREP_SCRIPT = `cd "$1" || exit 2
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git -c core.quotepath=off grep -n -I -i -F --untracked --no-color -e "$2" -- .
else
  find . -maxdepth 5 \\( -name .git -o -name node_modules -o -name .Trash -o -name Library \\) -prune -o -type f -size -2048k -print0 |
  xargs -0 grep -n -I -i -F -e "$2" /dev/null
fi |
LC_ALL=C awk 'match($0, /:[0-9]+:/) {
  f = substr($0, 1, RSTART - 1)
  if (f != cur) { if (++files > ${MAX_FILES}) { print "\\001"; exit } cur = f; n = 0 }
  if (++n <= ${COUNTED}) print substr($0, 1, RSTART + RLENGTH - 1) substr($0, RSTART + RLENGTH, 200)
}'`;

// git writes a name holding " or \\ (or a control character) as a quoted C string.
const unquote = p => {
  if (!p.startsWith('"') || !p.endsWith('"')) return p;
  try { return JSON.parse(p); } catch { return p; }
};

// -> { rows: [path], hits: { path: { lines: [{ line, text }], count, more } }, limited }
export function parseHits(stdout) {
  const rows = [], hits = {};
  let limited = false;
  for (const raw of stdout.split("\n")) {
    if (raw === "\u0001") { limited = true; continue; }
    const m = /^(.*?):(\d+):(.*?)\r?$/.exec(raw);
    if (!m) continue;
    const path = unquote(m[1]).replace(/^\.\//, "");
    if (!Object.hasOwn(hits, path)) { rows.push(path); hits[path] = { lines: [], count: 0, more: false }; }
    const h = hits[path];
    h.count++;
    if (h.lines.length < SHOWN) h.lines.push({ line: Number(m[2]), text: m[3] });
    else h.more = true;
  }
  return { rows, hits, limited };
}
