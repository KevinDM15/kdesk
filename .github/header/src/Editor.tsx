// nvim in the main pane: a file with changes against git. The changed lines get their bar and soft background.
import { interpolate, useCurrentFrame } from "remotion";
import { C, UNFOLD } from "./theme";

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

export const Editor = () => {
  const frame = useCurrentFrame();
  const marks = interpolate(frame, [UNFOLD + 40, UNFOLD + 56], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const cursorLine = Math.min(9, 1 + Math.floor(Math.max(0, frame - UNFOLD - 60) / 10));
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", fontSize: 14.5 }}>
      <div style={{ flex: 1, paddingTop: 10 }}>
        {LINES.map(([text, kind], i) => {
          const color = kind === "add" ? C.added : C.changed;
          const m = KEYWORD.exec(text);
          return (
            <div key={i} style={{ display: "flex", height: 23, alignItems: "center",
              background: kind ? `${color}${Math.round(marks * 0x26).toString(16).padStart(2, "0")}` : i === cursorLine ? C.raised : "transparent" }}>
              <div style={{ width: 8, height: "100%", display: "flex", justifyContent: "center" }}>
                {kind && <div style={{ width: 3, height: "100%", background: color, opacity: marks }} />}
              </div>
              <div style={{ width: 40, textAlign: "right", paddingRight: 14, color: i === cursorLine ? C.gold : C.dim }}>{i + 1}</div>
              <div style={{ whiteSpace: "pre", color: text.startsWith("#") ? C.dim : C.fg }}>
                {m ? <>{m[1]}<span style={{ color: C.blue }}>{m[2]}</span>{text.slice(m[0].length)}</> : text}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ height: 24, display: "flex", alignItems: "center", gap: 14, padding: "0 10px", background: C.raised, fontSize: 12.5 }}>
        <span style={{ background: C.accent, color: C.bg, padding: "0 8px" }}>NORMAL</span>
        <span>lib/notes.sh</span>
        <div style={{ flex: 1 }} />
        <span style={{ color: C.added, opacity: marks }}>+3</span>
        <span style={{ color: C.changed, opacity: marks }}>~1</span>
        <span style={{ color: C.muted }}>{cursorLine + 1}:1</span>
      </div>
    </div>
  );
};
