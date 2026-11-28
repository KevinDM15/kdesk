// .http files, as VS Code REST Client and JetBrains HTTP Client read them, so the same files work there too:
//   @base = http://localhost:3000          a variable, used as {{base}}
//   ### List users                         starts a request (its name)
//   GET {{base}}/users                     the request line (a bare URL means GET)
//   Accept: application/json               headers, up to the first blank line
//                                          then the body, up to the next ###
// Pure, so it can be tested alone.

const METHODS = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE|CONNECT";
const REQUEST = new RegExp(`^(${METHODS})\\s+(\\S+)(?:\\s+HTTP/[\\d.]+)?\\s*$`);
const BARE = /^(https?:\/\/|\{\{)\S*$/;
const VAR = /^@([\w.-]+)\s*=\s*(.*)$/;
const COMMENT = /^\s*(#|\/\/)/;

// Each request with `lines`: [first, end) of its block in the file, trailing blank lines left out.
export function parseHttp(text) {
  const lines = String(text ?? "").split("\n");
  const vars = {}, requests = [];
  const starts = [];
  lines.forEach((line, i) => { if (line.startsWith("###")) starts.push(i); });
  if (!starts.length || starts[0] > 0) starts.unshift(0);
  for (let s = 0; s < starts.length; s++) {
    const first = starts[s], stop = s + 1 < starts.length ? starts[s + 1] : lines.length;
    let name = lines[first].startsWith("###") ? lines[first].slice(3).trim() : "";
    let req = null, mode = "pre", body = [];
    for (let i = lines[first].startsWith("###") ? first + 1 : first; i < stop; i++) {
      const line = lines[i];
      if (mode === "pre") {
        const v = VAR.exec(line);
        if (v) { vars[v[1]] = v[2].trim(); continue; }
        const named = /^\s*(?:#|\/\/)\s*@name\s+(.+)$/.exec(line);
        if (named) { if (!name) name = named[1].trim(); continue; }
        if (!line.trim() || COMMENT.test(line)) continue;
        const m = REQUEST.exec(line.trim()), bare = BARE.test(line.trim());
        if (!m && !bare) continue;
        req = { name, method: m ? m[1] : "GET", url: m ? m[2] : line.trim(), headers: [], body: "" };
        mode = "headers";
      } else if (mode === "headers") {
        if (!line.trim()) { mode = "body"; continue; }
        if (COMMENT.test(line)) continue;
        const colon = line.indexOf(":");
        if (colon > 0) req.headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
      } else body.push(line);
    }
    if (!req) continue;
    while (body.length && !body[body.length - 1].trim()) body.pop();
    req.body = body.join("\n");
    let end = stop;
    while (end > first && !lines[end - 1].trim()) end--;
    requests.push({ ...req, lines: [first, end] });
  }
  return { vars, requests };
}

// {{name}} filled from `vars`, a variable's own {{...}} too (a few levels); unknown names stay as they are.
export function resolve(text, vars) {
  let out = String(text ?? "");
  for (let depth = 0; depth < 5; depth++) {
    const next = out.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, k) => (k in vars ? vars[k] : all));
    if (next === out) break;
    out = next;
  }
  return out;
}

function block(req) {
  const out = [`### ${req.name ?? ""}`.trimEnd(), `${req.method || "GET"} ${req.url}`];
  for (const [k, v] of req.headers ?? []) if (k) out.push(`${k}: ${v}`);
  if (req.body) out.push("", req.body);
  return out;
}

// The file with `old` (as parseHttp gave it) replaced by `req`; everything else as it was.
export function writeRequest(text, old, req) {
  const lines = String(text).split("\n");
  const [first, end] = old.lines;
  lines.splice(first, end - first, ...block(req));
  return lines.join("\n");
}

// The file with `req` added at its end.
export function appendRequest(text, req) {
  let base = String(text ?? "");
  if (base && !base.endsWith("\n")) base += "\n";
  if (base.trim()) base += "\n";
  return `${base}${block(req).join("\n")}\n`;
}

// The file without `old` (as parseHttp gave it), and without the blank lines that followed it.
export function removeRequest(text, old) {
  const lines = String(text).split("\n");
  let [first, end] = old.lines;
  while (end < lines.length && !lines[end].trim() && end < lines.length - 1) end++;
  lines.splice(first, end - first);
  return lines.join("\n");
}
