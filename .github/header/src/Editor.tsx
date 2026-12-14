// nvim in its tab: a file with changes against git. The changed lines get their bar and a soft background, as
// this setup's nvim draws them (mini.diff signs and config/difflines.lua).
import { useCurrentFrame } from "remotion";
import { C, T } from "./theme";
import { fade } from "./ui";

type Line = [string, "add" | "change" | null];
const LINES: Line[] = [
  ["# Notes stay on this computer, never in the repository.", null],
  ['KDESK_NOTES_PATH=".local/share/kdesk/notes.json"', "change"],
  ["", null],
  ["notes_export() {", null],
  ['  local shared="$HOME/$KDESK_SHARED_PATH"', null],
  ['  local target="$HOME/$KDESK_NOTES_PATH"', null],
  ['  [ -f "$shared" ] || return 0', null],
  ['  mkdir -p "$(dirname "$target")"', "add"],
  ['  jq -S "$KDESK_NOTES_FILTER" "$shared" >"$target"', "add"],
  ['  chmod 600 "$target"', "add"],
  ["}", null],
  ["", null],
  ["notes_merge() {", null],
  ['  [ -f "$HOME/$KDESK_NOTES_PATH" ] || return 0', null],
  ["  notes_apply", null],
  ["}", null],
];
const KEYWORD = /^(\s*)(local|return|mkdir|jq|chmod|notes_apply)\b/;
const hex = (k: number) => Math.round(k * 0x2a).toString(16).padStart(2, "0");

export const Editor = () => {
  const frame = useCurrentFrame();
  const marks = fade(frame, T.marks, 14);
  const cursor = Math.min(9, 1 + Math.floor(Math.max(0, frame - T.marks - 10) / 9));
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 14.5 }}>
      <div style={{ flex: 1, paddingTop: 8 }}>
        {LINES.map(([text, kind], i) => {
          const color = kind === "add" ? C.green : C.cyan;
          const m = KEYWORD.exec(text);
          return (
            <div key={i} style={{ display: "flex", height: 23, alignItems: "center",
              background: kind ? color + hex(marks) : i === cursor ? C.raised : "transparent" }}>
              <div style={{ width: 12, height: "100%", display: "flex", justifyContent: "center" }}>
                {kind && <div style={{ width: 3, height: "100%", background: color, opacity: marks }} />}
              </div>
              <div style={{ width: 34, textAlign: "right", paddingRight: 14, color: i === cursor ? C.accent : C.dim }}>{i + 1}</div>
              <div style={{ whiteSpace: "pre", color: text.startsWith("#") ? C.dim : C.fg }}>
                {m ? <>{m[1]}<span style={{ color: C.blue }}>{m[2]}</span>{text.slice(m[0].length)}</> : text}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ height: 24, display: "flex", alignItems: "center", gap: 14, paddingRight: 12, background: C.raised, fontSize: 13 }}>
        <span style={{ background: C.accent, padding: "0 10px", fontWeight: 700, height: "100%", color: C.fg, display: "flex", alignItems: "center" }}>NORMAL</span>
        <span>lib/notes.sh</span>
        <div style={{ flex: 1 }} />
        <span style={{ color: C.green, opacity: marks }}>+3</span>
        <span style={{ color: C.cyan, opacity: marks }}>~1</span>
        <span style={{ color: C.muted }}>{cursor + 1}:1</span>
      </div>
    </div>
  );
};
