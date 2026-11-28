// The kdesk installer, as it prints: the command is typed, then its eight real steps finish one after another.
import { useCurrentFrame } from "remotion";
import { C } from "./theme";

const COMMAND = "bash install.sh https://github.com/you/kdesk.git";
const STEPS = [
  ["Base prerequisites", "installed"],
  ["Homebrew", "installed"],
  ["Herdr app and core", "installed"],
  ["Command line tools", "nvim, lazygit, gh, ripgrep, fd, fzf"],
  ["Caskaydia Mono Nerd Font", "installed"],
  ["Optional extras", "Claude Code"],
  ["Restore your files", "786 files"],
  ["Verify your mods", "47 mods ok"],
];
const TYPED = 34, FIRST = 44, EVERY = 9;

export const Installer = () => {
  const frame = useCurrentFrame();
  const typed = COMMAND.slice(0, Math.floor((Math.min(frame, TYPED) / TYPED) * COMMAND.length));
  const shown = Math.max(0, Math.min(STEPS.length, Math.floor((frame - FIRST) / EVERY) + 1));
  const cursor = Math.floor(frame / 15) % 2 === 0 && frame < FIRST;
  return (
    <div style={{ padding: "34px 40px", fontSize: 19, lineHeight: "29px", whiteSpace: "pre" }}>
      <div>
        <span style={{ color: C.accent }}>❯ </span>{typed}
        {cursor && <span style={{ background: C.fg, color: C.bg }}> </span>}
      </div>
      {frame >= FIRST - 4 && <div style={{ color: C.blue, marginTop: 12 }}>== kdesk installer on macOS</div>}
      {STEPS.slice(0, shown).map(([title, note], i) => (
        <div key={title} style={{ marginTop: i === 0 ? 10 : 2 }}>
          <span style={{ color: C.blue }}>== [{i + 1}/8] </span>{title}
          <span style={{ color: C.added }}>  ✓ </span><span style={{ color: C.muted }}>{note}</span>
        </div>
      ))}
      {shown === STEPS.length && <div style={{ marginTop: 12, color: C.accent }}>Done. Open Herdr.</div>}
    </div>
  );
};
