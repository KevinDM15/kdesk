// The Files panel beside the pane: Tree / Touched, the search box with its two switches, and the tree, where a
// folder shows a dot when something inside it changed.
import { useCurrentFrame } from "remotion";
import { C, T } from "./theme";
import { Box, Icon, Logo, fade } from "./ui";

export const FILES_WIDTH = 330;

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

// The same icons the Files panel picks (omarchy-files/appearance.js).
const iconOf = (r: Row) => r.dir ? `f-${r.name === "tests" ? "folder_test" : "_folder"}${r.open ? "_open" : ""}`
  : r.name.endsWith(".sh") ? "f-shell" : r.name.endsWith(".md") ? "f-markdown" : "f-_file";

// The name turns from the text colour to its git colour as the marks appear.
const mix = (to: string, k: number) => {
  const a = [0xdc, 0xd7, 0xba], b = [1, 3, 5].map(i => parseInt(to.slice(i, i + 2), 16));
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;
};

export const FilesPanel = () => {
  const frame = useCurrentFrame();
  const marks = fade(frame, T.dirs, 12);
  return (
    <Box style={{ width: FILES_WIDTH, height: "100%", background: C.pane, fontSize: 13 }}>
      <div style={{ height: 40, display: "flex", alignItems: "center", gap: 6, padding: "0 12px", borderBottom: `1px solid ${C.border}` }}>
        <span style={{ padding: "3px 8px", borderRadius: 6, background: C.raised }}>Tree</span>
        <span style={{ padding: "3px 8px", color: C.muted }}>Touched</span>
        <div style={{ flex: 1 }} /><span style={{ color: C.dim }}>kdesk</span>
      </div>
      <div style={{ margin: "8px 10px", height: 28, display: "flex", alignItems: "center", gap: 8, padding: "0 8px", borderRadius: 8, border: `1px solid ${C.border}`, color: C.dim }}>
        <Icon name="search" size={13} color={C.dim} /><span style={{ flex: 1 }}>Search files…</span>
      </div>
      {ROWS.map(r => {
        const color = r.mark === "A" ? C.green : r.mark === "M" ? C.cyan : C.fg;
        return (
          <div key={r.name} style={{ height: 28, display: "flex", alignItems: "center", gap: 7, paddingLeft: 10 + r.depth * 18, paddingRight: 12 }}>
            <div style={{ width: 12 }}>{r.dir && <Icon name={r.open ? "chevron-down" : "chevron-right"} size={12} color={C.dim} />}</div>
            <Logo name={iconOf(r)} size={16} />
            <span style={{ flex: 1, color: r.mark ? mix(color, marks) : C.fg }}>{r.name}</span>
            {r.mark && <span style={{ color, opacity: marks, fontSize: 11 }}>{r.dir ? "●" : r.mark}</span>}
          </div>
        );
      })}
    </Box>
  );
};
