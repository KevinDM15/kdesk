export function gitStatus(xy) {
  if (xy.includes("U") || xy === "AA" || xy === "DD") return "U";
  if (xy.includes("D")) return "D";
  if (xy === "??" || xy.includes("A")) return "A";
  return xy.trim() ? "M" : null;
}

export function statusColor(status, t) {
  if (status === "A" || status === "D") return diffColors(t)[status === "A" ? "added" : "removed"];
  return t[{ M: "ansi3", U: "ansi5" }[status] ?? "foreground"];
}

const FILES = {
  "package.json": "node",
  "package-lock.json": "npm-lock",
  "tsconfig.json": "typescript-config",
  "jsconfig.json": "javascript-config",
  "readme.md": "readme",
  "dockerfile": "docker",
  "makefile": "makefile",
  "license": "license",
  "license.md": "license",
  ".gitignore": "git",
  ".gitattributes": "git",
  ".gitmodules": "git"
};
const EXTENSIONS = {
  "ts": "typescript",
  "mts": "typescript",
  "cts": "typescript",
  "tsx": "react-typescript",
  "js": "javascript",
  "mjs": "javascript",
  "cjs": "javascript",
  "jsx": "react",
  "py": "python",
  "java": "java",
  "rs": "rust",
  "go": "go",
  "json": "json",
  "jsonc": "json",
  "yaml": "yaml",
  "yml": "yaml",
  "toml": "toml",
  "xml": "xml",
  "ini": "config",
  "env": "config",
  "properties": "config",
  "lock": "lock",
  "md": "markdown",
  "mdx": "markdownx",
  "rst": "text",
  "txt": "text",
  "png": "image",
  "jpg": "image",
  "jpeg": "image",
  "gif": "image",
  "webp": "image",
  "svg": "svg",
  "ico": "image",
  "c": "c",
  "h": "c-header",
  "cpp": "cpp",
  "cs": "cs",
  "rb": "ruby",
  "php": "php",
  "sh": "shell",
  "bash": "shell",
  "zsh": "shell",
  "sql": "database",
  "css": "css",
  "scss": "scss",
  "html": "html",
  "vue": "vue",
  "svelte": "svelte",
  "kt": "kotlin",
  "swift": "swift"
};

export function fileAppearance(path) {
  const name = path.split("/").pop().toLowerCase();
  const icon = name.endsWith(".d.ts") ? "typescript-def" : name.startsWith(".env.") ? "config" : FILES[name] ?? EXTENSIONS[name.split(".").pop()] ?? "_file";
  return { icon };
}

// Removed lines red, added ones green. A theme's ANSI red and green are used when they are
// those colors; some themes (Hackerman) make every ANSI color green, so fixed ones stand in.
function hsl(hex) {
  const m = /^#([0-9a-f]{6})/i.exec(hex ?? "");
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)), l };
}
const hueIn = (hex, from, to) => {
  const c = hsl(hex);
  return Boolean(c) && c.s >= 0.35 && (from <= to ? c.h >= from && c.h <= to : c.h >= from || c.h <= to);
};
export function diffColors(t) {
  const light = (hsl(t.background)?.l ?? 0) > 0.5;
  return {
    removed: hueIn(t.ansi1, 330, 25) ? t.ansi1 : light ? "#cf222e" : "#f85149",
    added: hueIn(t.ansi2, 80, 170) ? t.ansi2 : light ? "#1a7f37" : "#3fb950",
  };
}

// Where a diff's first change is in the new file (null: no change). A deletion points at the line after the gap.
export function firstChangedLine(lines) {
  let next = 0;
  for (const line of lines) {
    const match = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { next = +match[1]; continue; }
    if (line[0] === "+") return next;
    if (line[0] === "-") return Math.max(1, next);
    if (line[0] === " ") next++;
  }
  return null;
}
