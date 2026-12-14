// Small pieces shared by the scenes: icons from the setup's own mods, the boxes, the Claude crab.
import { Img, interpolate, staticFile } from "remotion";
import type { CSSProperties, ReactNode } from "react";
import { C, GAP, R } from "./theme";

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

// A box of the layout: dark and rounded, with the slate border; `on` is the accent border of what has focus.
export const Box = ({ children, on = false, style }: { children?: ReactNode; on?: boolean; style?: CSSProperties }) => (
  <div style={{ background: C.chrome, border: `2px solid ${on ? C.accent : C.border}`, borderRadius: R, overflow: "hidden", ...style }}>{children}</div>
);

export const Gap = () => <div style={{ height: GAP, flex: "none" }} />;

// A small filled square, the status mark of spaces; `round` is the dot of machines and agents.
export const Dot = ({ color, size = 7, round = false }: { color: string; size?: number; round?: boolean }) => (
  <div style={{ width: size, height: size, background: color, borderRadius: round ? size : 1, flex: "none" }} />
);

// A rounded chip of the top bar and the tab bar.
export const Chip = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <div style={{ height: 26, display: "flex", alignItems: "center", gap: 8, padding: "0 10px", borderRadius: 7,
    border: `1px solid ${C.border}`, ...style }}>{children}</div>
);

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const fade = (frame: number, from: number, length = 10) => interpolate(frame, [from, from + length], [0, 1], clamp);
