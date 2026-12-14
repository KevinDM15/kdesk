// The README header: this setup's Herdr window over its wallpaper. In one terminal tab the kdesk installer runs;
// then nvim opens in a tab of its own and shows the changed lines, the Files panel opens with its folder dots, and
// the GitHub account is switched from the tab bar. Everything shown is made up.
import { AbsoluteFill, continueRender, delayRender, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { loadFont } from "@remotion/fonts";
import { C, FONT, GAP, SIDE, T } from "./theme";
import { Box, Icon, clamp } from "./ui";
import { TopBar, LeftColumn, TabBar } from "./Chrome";
import { Installer } from "./Installer";
import { Editor } from "./Editor";
import { FilesPanel, FILES_WIDTH } from "./FilesPanel";
import { AccountPopup, activeAccount } from "./AccountPopup";

export const DURATION = T.end;

const waitFont = delayRender("fonts");
Promise.all([
  loadFont({ family: FONT, url: staticFile("CaskaydiaMono.ttf"), weight: "400" }),
  loadFont({ family: FONT, url: staticFile("CaskaydiaMono-Bold.ttf"), weight: "700" }),
]).then(() => continueRender(waitFont));

// The focused pane: its header row (program, title, folder) and what runs in it.
const Pane = () => {
  const frame = useCurrentFrame();
  const nvim = frame >= T.nvim;
  const show = interpolate(frame, [T.nvim, T.nvim + 8], [0, 1], clamp);
  return (
    <Box on style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", background: C.pane }}>
      <div style={{ height: 36, flex: "none", display: "flex", alignItems: "center", gap: 10, padding: "0 14px",
        borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
        <Icon name={nvim ? "nvim" : "shell"} size={15} color={nvim ? "#57A143" : C.muted} />
        <b>{nvim ? "nvim" : "kdesk install"}</b><span style={{ color: C.dim }}>~/code/kdesk</span>
        <div style={{ flex: 1 }} />
        {!nvim && frame >= T.steps && frame < T.nvim - 8 && <Icon name="spinner" size={14} color={C.yellow} />}
      </div>
      <div style={{ flex: 1, position: "relative" }}>
        <div style={{ position: "absolute", inset: 0, opacity: 1 - show }}><Installer /></div>
        <div style={{ position: "absolute", inset: 0, opacity: show }}><Editor /></div>
      </div>
    </Box>
  );
};

export const Header = () => {
  const frame = useCurrentFrame();
  const files = interpolate(frame, [T.files, T.files + 12], [0, 1], clamp);
  const loop = interpolate(frame, [T.end - 10, T.end], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.fg, background: C.chrome }}>
      <Img src={staticFile("wallpaper.webp")} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover" }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", opacity: loop }}>
        <div style={{ background: C.chrome }}><TopBar /></div>
        <div style={{ flex: 1, display: "flex", gap: GAP, padding: `${GAP - 2}px ${GAP + 2}px ${GAP + 2}px`, minHeight: 0 }}>
          <div style={{ width: SIDE, flex: "none" }}><LeftColumn /></div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: GAP, minWidth: 0 }}>
            <TabBar account={activeAccount(frame)} />
            <div style={{ flex: 1, display: "flex", gap: GAP * files, minHeight: 0 }}>
              <Pane />
              <div style={{ width: FILES_WIDTH * files, flex: "none", overflow: "hidden" }}><FilesPanel /></div>
            </div>
          </div>
        </div>
      </div>
      <AccountPopup />
    </AbsoluteFill>
  );
};
