// What this setup looks like, measured on a screenshot of it: Herdr's "hackerman" theme with the gold accent
// settings.json sets, the omarchy layout's boxes over the synth-scape wallpaper, Caskaydia Mono everywhere.
// Sizes are the app's logical pixels on a 1470x863 window.
export const C = {
  chrome: "#080910",
  pane: "#0B0C16",
  raised: "#1b1d2a",
  border: "#2d3450",
  fg: "#ddf7ff",
  muted: "#9aa3bd",
  dim: "#5f6885",
  gold: "#e2c85a",
  coral: "#e8734f",
  green: "#4fe88f",
  cyan: "#50f7d4",
  blue: "#829dd4",
};
export const FONT = "Caskaydia Mono";
export const W = 1470, H = 863;
export const GAP = 6;                  // between boxes; the wallpaper shows through
export const TOP = 36;                 // top bar
export const SIDE = 172;               // left column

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
