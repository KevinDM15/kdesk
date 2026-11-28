// Small pieces of the HTTP panel's view. Pure, so they can be tested alone.
export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

export const headersText = list => list.map(([k, v]) => `${k}: ${v}`).join("\n");

// "Name: value" per line; blank lines and lines without a name are skipped.
export function parseHeaders(text) {
  return String(text ?? "").split("\n").map(line => {
    const i = line.indexOf(":");
    return i > 0 ? [line.slice(0, i).trim(), line.slice(i + 1).trim()] : null;
  }).filter(h => h && h[0]);
}

export const nextMethod = m => METHODS[(METHODS.indexOf(m) + 1) % METHODS.length] ?? "GET";

// Fixed colours, as API tools use them, so they mean the same in every theme (some themes are all greens).
export const METHOD_COLORS = { GET: "#49cc90", POST: "#fca130", PUT: "#61affe", PATCH: "#b48cff", DELETE: "#f93e3e" };
export const methodColor = (m, t) => METHOD_COLORS[m] ?? t.muted;
export const DANGER = "#f93e3e";
// A response status: 2xx green, 3xx orange, 4xx/5xx red.
export const statusColor = code => (code < 300 ? "#49cc90" : code < 400 ? "#fca130" : "#f93e3e");

export function shortSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

// The file's path inside the project, or its name when it is outside.
export const fileLabel = (path, root) => (root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path.slice(path.lastIndexOf("/") + 1));
