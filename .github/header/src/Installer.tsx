// The kdesk installer in a terminal tab, as it prints: the command is typed, then its eight real steps finish.
import { useCurrentFrame } from "remotion";
import { C, T } from "./theme";

const COMMAND = "kdesk install";
const STEPS = [
  ["Base prerequisites", "already done"],
  ["Homebrew", "already done"],
  ["Herdr app and core", "installed"],
  ["Command line tools", "nvim, lazygit, gh, ripgrep, fd, fzf"],
  ["Caskaydia Mono Nerd Font", "installed"],
  ["Optional extras", "Claude Code"],
  ["Restore your files", "802 files"],
  ["Verify your mods", "48 mods ok"],
];
const EVERY = 10;

export const Installer = () => {
  const frame = useCurrentFrame();
  const typed = COMMAND.slice(0, Math.max(0, Math.floor((frame - T.type) / 2)));
  const shown = Math.max(0, Math.min(STEPS.length, Math.floor((frame - T.steps) / EVERY) + 1));
  const done = shown === STEPS.length && frame >= T.steps + STEPS.length * EVERY;
  const cursor = Math.floor(frame / 15) % 2 === 0;
  return (
    <div style={{ padding: "14px 16px", fontSize: 14.5, lineHeight: "23px", whiteSpace: "pre" }}>
      <div>
        <span style={{ color: C.blue }}>~/code/kdesk</span> <span style={{ color: C.green }}>main</span>
      </div>
      <div>
        <span style={{ color: C.accent }}>❯ </span>{typed}
        {frame < T.steps && cursor && <span style={{ background: C.fg }}> </span>}
      </div>
      {frame >= T.steps - 6 && <div style={{ marginTop: 10, color: C.muted }}>== kdesk installer on macOS</div>}
      {STEPS.slice(0, shown).map(([title, note], i) => (
        <div key={title} style={{ marginTop: i === 0 ? 8 : 0 }}>
          <span style={{ color: C.muted }}>== [{i + 1}/8] </span><b>{title}</b>
          <span style={{ color: C.green }}>  ✓ </span><span style={{ color: C.muted }}>{note}</span>
        </div>
      ))}
      {done && <div style={{ marginTop: 10, color: C.green }}>Your setup is ready.</div>}
    </div>
  );
};
