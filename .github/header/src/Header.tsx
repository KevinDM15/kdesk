// The README header: the kdesk installer runs in a terminal, then the window unfolds into the Herdr setup it
// restores (top bar, spaces, tabs, nvim with changed lines, the Files panel). Everything shown is made up.
import { AbsoluteFill, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont } from "@remotion/fonts";
import { C, FONT, UNFOLD } from "./theme";
import { Installer } from "./Installer";
import { Editor } from "./Editor";
import { FilesPanel } from "./FilesPanel";
import { AccountPopup, activeAccount } from "./AccountPopup";

export const DURATION = 330;            // 11 s at 30 fps, then the GIF loops

const waitFont = delayRender("font");
loadFont({ family: FONT, url: staticFile("CaskaydiaMono.ttf") }).then(() => continueRender(waitFont));

// 0 -> 1 as the chrome slides in, starting at `from`.
const useIn = (from: number) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  return spring({ frame: frame - from, fps, config: { damping: 18, stiffness: 120 } });
};

const TopBar = () => {
  const frame = useCurrentFrame(), k = useIn(UNFOLD);
  const ram = 404 + Math.round(6 * Math.sin(frame / 11)), cpu = 6 + Math.round(3 * Math.abs(Math.sin(frame / 17)));
  return (
    <div style={{ height: 30, display: "flex", alignItems: "center", gap: 18, padding: "0 14px", background: C.canvas,
      borderBottom: `1px solid ${C.border}`, transform: `translateY(${(1 - k) * -30}px)`, opacity: k, fontSize: 12, color: C.muted }}>
      <div style={{ width: 11, height: 11, background: C.accent, borderRadius: 2 }} />
      <span style={{ color: C.border }}>│</span>
      <span>~/code/kdesk</span>
      <div style={{ flex: 1 }} />
      <span>RAM <b style={{ color: C.fg, fontWeight: 400 }}>{ram} MB</b></span>
      <span>CPU <b style={{ color: C.fg, fontWeight: 400 }}>{cpu}%</b></span>
      <div style={{ flex: 1 }} />
      <span>5h</span>
      <div style={{ width: 90, height: 5, background: C.border }}><div style={{ width: "22%", height: "100%", background: C.gold }} /></div>
      <span>22%</span>
    </div>
  );
};

const Sidebar = () => {
  const k = useIn(UNFOLD + 4);
  const space = (name: string, on: boolean) => (
    <div style={{ padding: "6px 12px", color: on ? C.fg : C.muted, background: on ? C.raised : "transparent",
      borderLeft: `2px solid ${on ? C.accent : "transparent"}` }}>{name}</div>
  );
  return (
    <div style={{ width: 170, background: C.canvas, borderRight: `1px solid ${C.border}`, fontSize: 13,
      transform: `translateX(${(1 - k) * -170}px)`, opacity: k, paddingTop: 10 }}>
      <div style={{ padding: "0 12px 6px", fontSize: 11, color: C.dim }}>Spaces</div>
      {space("kdesk", true)}{space("api", false)}{space("blog", false)}
      <div style={{ padding: "18px 12px 6px", fontSize: 11, color: C.dim }}>Agents</div>
      <div style={{ padding: "6px 12px", color: C.muted, display: "flex", gap: 8, alignItems: "center" }}>
        <div style={{ width: 7, height: 7, borderRadius: 4, background: C.accent }} />claude
      </div>
    </div>
  );
};

const Tabs = () => {
  const k = useIn(UNFOLD + 8), frame = useCurrentFrame();
  const tab = (name: string, on: boolean) => (
    <div style={{ padding: "0 18px", height: "100%", display: "flex", alignItems: "center", borderRight: `1px solid ${C.border}`,
      background: on ? C.fg + "1a" : "transparent", color: on ? C.fg : C.muted }}>{name}</div>
  );
  const panel = (name: string, on: boolean) => (
    <div style={{ padding: "0 14px", height: "100%", display: "flex", alignItems: "center", borderLeft: `1px solid ${C.border}`,
      background: on ? C.fg + "2e" : "transparent", color: on ? C.fg : C.muted }}>{name}</div>
  );
  return (
    <div style={{ height: 36, display: "flex", alignItems: "center", background: C.canvas, borderBottom: `1px solid ${C.border}`,
      fontSize: 12.5, opacity: k }}>
      {tab("nvim", true)}{tab("zsh", false)}
      <div style={{ width: 36, textAlign: "center", color: C.dim }}>+</div>
      <div style={{ flex: 1 }} />
      {panel(`◯ ${activeAccount(frame)}`, false)}{panel("Files", true)}{panel("Changes", false)}
    </div>
  );
};

export const Header = () => {
  const frame = useCurrentFrame();
  const k = useIn(UNFOLD);
  // One after the other, never both: the installer fades out as the chrome arrives, then nvim fades in.
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const out = interpolate(frame, [UNFOLD - 6, UNFOLD + 4], [1, 0], clamp);
  const into = interpolate(frame, [UNFOLD + 10, UNFOLD + 22], [0, 1], clamp);
  const fadeLoop = interpolate(frame, [DURATION - 12, DURATION], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill style={{ background: C.canvas, fontFamily: FONT, color: C.fg, opacity: fadeLoop }}>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ height: 30 * k, overflow: "hidden" }}><TopBar /></div>
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          <div style={{ width: 170 * k, overflow: "hidden", flexShrink: 0 }}><Sidebar /></div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
            <div style={{ height: 36 * k, overflow: "hidden" }}><Tabs /></div>
            <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
              <div style={{ flex: 1, position: "relative", background: C.bg, minWidth: 0 }}>
                <div style={{ position: "absolute", inset: 0, opacity: out }}><Installer /></div>
                <div style={{ position: "absolute", inset: 0, opacity: into }}><Editor /></div>
              </div>
              <div style={{ width: 290 * k, overflow: "hidden", flexShrink: 0 }}><FilesPanel /></div>
            </div>
          </div>
        </div>
      </div>
      <AccountPopup />
    </AbsoluteFill>
  );
};
