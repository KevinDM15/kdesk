// The Files panel: the project tree, where a folder shows a dot when something inside it changed.
import { interpolate, useCurrentFrame } from "remotion";
import { C, UNFOLD } from "./theme";

type Row = { name: string; depth: number; dir?: boolean; open?: boolean; mark?: "A" | "M" };
const ROWS: Row[] = [
  { name: ".github", depth: 0, dir: true },
  { name: "lib", depth: 0, dir: true, open: true, mark: "M" },
  { name: "commands", depth: 1, dir: true },
  { name: "notes.sh", depth: 1, mark: "M" },
  { name: "ui.sh", depth: 1 },
  { name: "manifest", depth: 0, dir: true },
  { name: "tests", depth: 0, dir: true, open: true, mark: "A" },
  { name: "test_notes_local.sh", depth: 1, mark: "A" },
  { name: "test_save.sh", depth: 1 },
  { name: "install.sh", depth: 0 },
  { name: "README.md", depth: 0 },
];

export const FilesPanel = () => {
  const frame = useCurrentFrame();
  const marks = interpolate(frame, [UNFOLD + 62, UNFOLD + 76], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ width: 290, height: "100%", background: C.bg, borderLeft: `1px solid ${C.border}`, fontSize: 13 }}>
      <div style={{ height: 40, display: "flex", alignItems: "center", padding: "0 14px", borderBottom: `1px solid ${C.border}`,
        color: C.muted, fontSize: 12 }}>
        <span style={{ color: C.fg }}>Tree</span><span style={{ marginLeft: 14 }}>Touched</span>
        <div style={{ flex: 1 }} /><span style={{ color: C.dim }}>kdesk</span>
      </div>
      <div style={{ paddingTop: 6 }}>
        {ROWS.map(r => {
          const color = r.mark === "A" ? C.added : r.mark === "M" ? C.changed : C.fg;
          return (
            <div key={r.name} style={{ height: 27, display: "flex", alignItems: "center", gap: 8, paddingLeft: 12 + r.depth * 18, paddingRight: 12 }}>
              <span style={{ width: 10, color: C.dim, fontSize: 10 }}>{r.dir ? (r.open ? "▾" : "▸") : ""}</span>
              <span style={{ color: r.dir ? C.blue : C.muted, fontSize: 12 }}>{r.dir ? "■" : "▪"}</span>
              <span style={{ flex: 1, color: r.mark ? mix(color, marks) : C.fg }}>{r.name}</span>
              {r.mark && <span style={{ color, opacity: marks, fontSize: 11 }}>{r.dir ? "●" : r.mark}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// The name turns from the normal text colour to its git colour as the marks appear.
const mix = (to: string, k: number) => {
  const a = [0xdd, 0xf7, 0xff], b = [1, 3, 5].map(i => parseInt(to.slice(i, i + 2), 16));
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;
};
