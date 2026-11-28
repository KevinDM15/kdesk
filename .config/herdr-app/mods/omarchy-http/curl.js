// Runs one request with curl (here or on the space's machine) and reads what came back. Pure, so it can be tested
// alone. Everything the person typed goes to curl as separate arguments, never inside the shell text.

// $1 method, $2 url, $3 body (empty: none), then the -H pairs. The body goes in on stdin. Status, time and size are
// written to stderr after curl's own messages, so the body on stdout stays exactly as it came.
const SCRIPT = `m=$1; url=$2; body=$3; shift 3
set -- -sS -i --max-time 60 -X "$m" -w '%{stderr}\\n%{http_code} %{time_total} %{size_download}' "$@"
if [ -n "$body" ]; then printf %s "$body" | curl "$@" --data-binary @- -- "$url"; else curl "$@" -- "$url"; fi`;

export function curlArgs({ method, url, headers = [], body = "" }) {
  const h = headers.filter(([k]) => k).flatMap(([k, v]) => ["-H", `${k}: ${v}`]);
  return ["sh", ["-c", SCRIPT, "sh", method || "GET", url, body ?? "", ...h]];
}

// curl -i output: one header block per response (a 100 Continue comes first), then the body.
export function parseResponse(r) {
  const err = String(r?.stderr ?? "").trimEnd().split("\n");
  const metrics = /^(\d{3}) ([\d.]+) (\d+)$/.exec(err[err.length - 1] ?? "");
  const status = metrics ? Number(metrics[1]) : 0;
  if (!r || r.code !== 0 || !status) {
    const why = err.filter(line => !/^\d{3} [\d.]+ \d+$/.test(line)).join("\n").replace(/^curl: \(\d+\) /, "").trim();
    return { ok: false, error: why || "No answer" };
  }
  let text = String(r.stdout ?? ""), head = "";
  while (/^HTTP\/[\d.]+ \d{3}/.test(text)) {
    const cut = text.search(/\r?\n\r?\n/);
    if (cut < 0) { head = text; text = ""; break; }
    head = text.slice(0, cut);
    text = text.slice(cut).replace(/^\r?\n\r?\n/, "");
  }
  const [line, ...rest] = head.split(/\r?\n/);
  const reason = (/^HTTP\/[\d.]+ \d{3} ?(.*)$/.exec(line ?? "")?.[1] ?? "").trim();
  const headers = rest.map(h => { const i = h.indexOf(":"); return [h.slice(0, i).trim(), h.slice(i + 1).trim()]; }).filter(([k]) => k);
  const type = headers.find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
  return { ok: true, status, reason, ms: Math.round(Number(metrics[2]) * 1000), size: Number(metrics[3]), headers, body: text, type };
}

// What the response viewer shows: JSON indented when it parses, and the editor language for the colours.
export function prettyBody(body, type) {
  const t = String(type ?? "").toLowerCase();
  const language = /json/.test(t) ? "json" : /html/.test(t) ? "html" : /xml/.test(t) ? "xml" : "text";
  if (language === "json") {
    try { return { text: JSON.stringify(JSON.parse(body), null, 2), language }; } catch { /* not valid JSON: as it came */ }
  }
  return { text: String(body ?? ""), language };
}
