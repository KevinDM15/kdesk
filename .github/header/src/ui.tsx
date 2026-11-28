// Small pieces shared by the scenes: icons from the setup's own mods, the boxes, the Claude crab.
import { Img, interpolate, staticFile } from "remotion";
import type { CSSProperties, ReactNode } from "react";
import { C, GAP } from "./theme";

// A one-colour icon (the mods' SVGs draw with currentColor), painted through a mask.
export const Icon = ({ name, size = 14, color = C.muted, style }: { name: string; size?: number; color?: string; style?: CSSProperties }) => (
  <div style={{ width: size, height: size, flex: "none", background: color, ...style,
    WebkitMaskImage: `url(${staticFile(`icons/${name}.svg`)})`, WebkitMaskSize: "contain",
    WebkitMaskRepeat: "no-repeat", WebkitMaskPosition: "center" }} />
);

// An icon with its own colours (the Claude crab, the nvim logo).
export const Logo = ({ name, size = 15 }: { name: string; size?: number }) => (
  <Img src={staticFile(`icons/${name}.svg`)} style={{ width: size, height: size, flex: "none" }} />
);

// A box of the layout: dark, with the slate border; `on` is the gold border of what has focus.
export const Box = ({ children, on = false, style }: { children?: ReactNode; on?: boolean; style?: CSSProperties }) => (
  <div style={{ background: C.chrome, border: `2px solid ${on ? C.gold : C.border}`, overflow: "hidden", ...style }}>{children}</div>
);

export const Gap = () => <div style={{ height: GAP, flex: "none" }} />;

// A small filled square, the status dot of spaces and agents.
export const Dot = ({ color, size = 8 }: { color: string; size?: number }) => (
  <div style={{ width: size, height: size, background: color, flex: "none" }} />
);

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const fade = (frame: number, from: number, length = 10) => interpolate(frame, [from, from + length], [0, 1], clamp);
