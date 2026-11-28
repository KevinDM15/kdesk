// The GitHub account switcher of the tab bar: it opens, a second account is picked, it closes.
import { interpolate, useCurrentFrame } from "remotion";
import { C } from "./theme";

export const OPEN = 236, PICK = 268, CLOSE = 284;
export const activeAccount = (frame: number) => (frame >= CLOSE ? "hubot" : "octocat");

export const AccountPopup = () => {
  const frame = useCurrentFrame();
  if (frame < OPEN || frame >= CLOSE + 6) return null;
  const k = interpolate(frame, [OPEN, OPEN + 6, CLOSE, CLOSE + 6], [0, 1, 1, 0], { extrapolateRight: "clamp" });
  const row = (name: string, on: boolean, hover: boolean) => (
    <div style={{ height: 30, display: "flex", alignItems: "center", gap: 10, padding: "0 10px",
      background: hover ? C.fg + "14" : "transparent", color: on ? C.accent : C.fg }}>
      <span style={{ width: 10 }}>{on ? "●" : ""}</span>{name}
    </div>
  );
  return (
    <div style={{ position: "absolute", top: 70, right: 175, width: 230, padding: 5, background: C.raised,
      border: `1px solid ${C.border}`, fontSize: 13, opacity: k, transform: `translateY(${(1 - k) * -6}px)`,
      boxShadow: "0 10px 30px rgba(0,0,0,.5)" }}>
      <div style={{ padding: "4px 10px 6px", fontSize: 10.5, color: C.dim }}>GitHub account (gh)</div>
      {row("octocat", frame < PICK, false)}
      {row(frame >= PICK ? "Switching…" : "hubot", false, frame >= OPEN + 16)}
    </div>
  );
};
