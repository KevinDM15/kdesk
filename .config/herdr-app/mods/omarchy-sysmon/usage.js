// CPU and memory of Herdr's processes: the script that reads them and the sum. Pure, so it can be tested alone.
// Memory is `footprint` on macOS; elsewhere the resident size, which ps gives in KB.
export const SCRIPT = `
for p in $( { echo "$PPID"; pgrep -x herdr-core; pgrep -f 'herdr-core/active/Herdr'; } | sort -un | grep -vx "$$" ); do
  c=$(ps -o %cpu= -p "$p" 2>/dev/null | tr -d ' ')
  if command -v footprint >/dev/null 2>&1; then
    m=$(footprint -p "$p" 2>/dev/null | grep -m1 'phys_footprint:' | sed 's/.*phys_footprint: *//')
  else
    m="$(ps -o rss= -p "$p" 2>/dev/null | tr -d ' ') KB"
  fi
  printf '%s\\t%s\\n' "\${c:-0}" "$m"
done`;

const UNIT = { B: 1 / 1048576, KB: 1 / 1024, MB: 1, GB: 1024 };
export function parse(text) {
  let cpu = 0, mb = 0;
  for (const line of text.split("\n")) {
    const [c, m] = line.split("\t");
    if (c === undefined || c === "") continue;
    cpu += Number(c) || 0;
    const hit = /([\d.,]+)\s*(B|KB|MB|GB)/.exec(m ?? "");
    if (hit) mb += (Number(hit[1].replace(",", ".")) || 0) * UNIT[hit[2]];
  }
  return { cpu, mb };
}
