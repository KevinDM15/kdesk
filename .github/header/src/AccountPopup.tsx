// The GitHub account switcher of the tab bar: it opens under the account, a second account is picked, it closes.
import { interpolate, useCurrentFrame } from "remotion";
import { C, T } from "./theme";
import { clamp } from "./ui";

export const activeAccount = (frame: number) => (frame >= T.close ? "hubot" : "octocat");

export const AccountPopup = () => {
  const frame = useCurrentFrame();
  if (frame < T.popup || frame >= T.close + 6) return null;
  const k = interpolate(frame, [T.popup, T.popup + 5, T.close, T.close + 6], [0, 1, 1, 0], clamp);
  const row = (name: string, on: boolean, hover: boolean) => (
    <div style={{ height: 30, display: "flex", alignItems: "center", gap: 10, padding: "0 10px",
      borderRadius: 6, background: hover ? C.fg + "14" : "transparent", color: on ? C.accent : C.fg }}>
      <span style={{ width: 10 }}>{on ? "●" : ""}</span>{name}
    </div>
  );
  return (
    <div style={{ position: "absolute", top: 80, right: 272, width: 250, padding: 5, background: C.chrome,
      border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, opacity: k, transform: `translateY(${(1 - k) * -6}px)`,
      boxShadow: "0 12px 30px rgba(0,0,0,.6)" }}>
      <div style={{ padding: "4px 10px 6px", fontSize: 11, color: C.dim }}>GitHub account (gh)</div>
      {row("octocat", frame < T.pick, false)}
      {row(frame >= T.pick ? "Switching…" : "hubot", false, frame >= T.popup + 14)}
    </div>
  );
};
