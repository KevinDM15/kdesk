// What this setup looks like, measured on a screenshot of it: Herdr's "kanagawa" theme with the blue accent the
// omarchy mods use, rounded boxes over the kanagawa wallpaper, Caskaydia Mono everywhere.
// Sizes are the app's logical pixels on a 1470x863 window.
export const C = {
  chrome: "#17171e",
  pane: "#1f1f28",
  raised: "#3e3e44",
  border: "#54546d",
  fg: "#dcd7ba",
  muted: "#a6a69c",
  dim: "#727169",
  accent: "#4152fc",
  coral: "#e8734f",
  green: "#76946a",
  yellow: "#c0a36e",
  red: "#c34043",
  blue: "#7e9cd8",
  cyan: "#7aa89f",
};
export const FONT = "Caskaydia Mono";
export const W = 1470, H = 863;
export const GAP = 6;                  // between boxes; the wallpaper shows through
export const TOP = 36;                 // top bar
export const SIDE = 172;               // left column
export const R = 10;                   // corner radius of the layout's boxes

// Timeline (frames at 30 fps).
export const T = {
  type: 8,          // `kdesk install` is typed
  steps: 40,        // the installer's steps start
  nvim: 128,        // a nvim tab opens
  marks: 156,       // changed lines get their colour
  files: 186,       // the Files panel opens
  dirs: 206,        // folders get their dot
  popup: 246,       // the GitHub account switcher opens
  pick: 276,
  close: 292,
  end: 360,
};
