// Bringing requests into the HTTP panel from elsewhere. Pure, so it can be tested alone.
//   fromCurl(text)    a curl command (a browser's "Copy as cURL", a doc, a colleague) -> one request, or null
//   fromPostman(json) a Postman collection v2.x export -> { name, text }: the text of an .http file
import { appendRequest } from "./httpfile.js";

// ---- base64 for Basic auth (no btoa in every runtime) ----
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64(text) {
  const bytes = [...unescape(encodeURIComponent(text))].map(c => c.charCodeAt(0));
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = bytes.slice(i, i + 3), n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return out;
}
const basic = (user, pass) => ["Authorization", `Basic ${base64(`${user}:${pass ?? ""}`)}`];

// ---- curl ----

// Shell words: '...', "..." (with \ escapes), $'...' (C escapes), \ outside quotes, line continuations.
function words(text) {
  const out = [];
  let cur = null, i = 0;
  const s = String(text).replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ");
  const C = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"' };
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { if (cur !== null) { out.push(cur); cur = null; } i++; continue; }
    cur ??= "";
    if (ch === "$" && s[i + 1] === "'") {
      i += 2;
      while (i < s.length && s[i] !== "'") { if (s[i] === "\\" && i + 1 < s.length) { cur += C[s[i + 1]] ?? s[i + 1]; i += 2; } else cur += s[i++]; }
      i++;
    } else if (ch === "'") {
      const end = s.indexOf("'", i + 1);
      cur += s.slice(i + 1, end < 0 ? s.length : end); i = end < 0 ? s.length : end + 1;
    } else if (ch === '"') {
      i++;
      while (i < s.length && s[i] !== '"') { if (s[i] === "\\" && /["\\$`]/.test(s[i + 1] ?? "")) { cur += s[i + 1]; i += 2; } else cur += s[i++]; }
      i++;
    } else if (ch === "\\" && i + 1 < s.length) { cur += s[i + 1]; i += 2; }
    else { cur += ch; i++; }
  }
  if (cur !== null) out.push(cur);
  return out;
}

const DATA = new Set(["-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--data-urlencode", "--json"]);
const WITH_VALUE = new Set(["-o", "--output", "-m", "--max-time", "--connect-timeout", "-A", "--user-agent", "-e", "--referer", "-x", "--proxy", "--retry", "-w", "--write-out", "-c", "--cookie-jar"]);

export function fromCurl(text) {
  const w = words(text);
  if (w[0] !== "curl") return null;
  let method = null, url = null, get = false;
  const headers = [], data = [];
  for (let i = 1; i < w.length; i++) {
    const a = w[i], next = () => w[++i] ?? "";
    const long = /^(--[\w-]+)=(.*)$/.exec(a);
    const flag = long ? long[1] : a, value = () => (long ? long[2] : next());
    if (flag === "-X" || flag === "--request") method = value().toUpperCase();
    else if (flag === "-H" || flag === "--header") {
      const h = value(), at = h.indexOf(":");
      if (at > 0) headers.push([h.slice(0, at).trim(), h.slice(at + 1).trim()]);
    } else if (DATA.has(flag)) {
      if (flag === "--json") headers.push(["Content-Type", "application/json"]);
      data.push(value());
    } else if (flag === "-u" || flag === "--user") { const [user, ...pass] = value().split(":"); headers.push(basic(user, pass.join(":"))); }
    else if (flag === "-b" || flag === "--cookie") headers.push(["Cookie", value()]);
    else if (flag === "-G" || flag === "--get") get = true;
    else if (flag === "--url") url = value();
    else if (WITH_VALUE.has(flag)) value();
    else if (/^-X[A-Z]+$/.test(a)) method = a.slice(2);
    else if (!a.startsWith("-") && url === null) url = a;
  }
  if (!url) return null;
  if (get && data.length) { url += (url.includes("?") ? "&" : "?") + data.join("&"); data.length = 0; }
  return { name: "", method: method ?? (data.length ? "POST" : "GET"), url, headers, body: data.join("&") };
}

// ---- Postman ----

const enabled = list => (list ?? []).filter(x => x && !x.disabled);

function authHeader(auth) {
  if (!auth || auth.type === "noauth") return null;
  const get = (k) => enabled(auth[auth.type]).find(x => x.key === k)?.value ?? "";
  if (auth.type === "bearer") return ["Authorization", `Bearer ${get("token")}`];
  if (auth.type === "basic") return basic(get("username"), get("password"));
  if (auth.type === "apikey" && get("in") !== "query") return [get("key") || "X-API-Key", get("value")];
  return null;
}

function bodyOf(body, headers) {
  if (!body || body.disabled) return "";
  const has = name => headers.some(([k]) => k.toLowerCase() === name);
  if (body.mode === "raw") {
    const lang = body.options?.raw?.language;
    const type = { json: "application/json", xml: "application/xml", html: "text/html", text: "text/plain" }[lang];
    if (type && !has("content-type")) headers.unshift(["Content-Type", type]);
    return body.raw ?? "";
  }
  if (body.mode === "urlencoded") {
    if (!has("content-type")) headers.unshift(["Content-Type", "application/x-www-form-urlencoded"]);
    return enabled(body.urlencoded).map(p => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value ?? "")}`).join("&");
  }
  if (body.mode === "graphql") {
    if (!has("content-type")) headers.unshift(["Content-Type", "application/json"]);
    let variables = {};
    try { variables = JSON.parse(body.graphql?.variables || "{}"); } catch { /* left empty */ }
    return JSON.stringify({ query: body.graphql?.query ?? "", variables }, null, 2);
  }
  return ""; // form-data and files have no text form in an .http file
}

const urlOf = url => (typeof url === "string" ? url : url?.raw ?? "");

export function fromPostman(json) {
  let col;
  try { col = JSON.parse(json); } catch { throw new Error("This file is not JSON"); }
  if (!col?.info || !Array.isArray(col.item)) throw new Error("This is not a Postman collection (export it as Collection v2.1)");
  const requests = [];
  const walk = (items, prefix, inherited) => {
    for (const it of items ?? []) {
      const auth = it.request?.auth ?? it.auth ?? inherited;
      if (Array.isArray(it.item)) { walk(it.item, `${prefix}${it.name} / `, it.auth ?? inherited); continue; }
      if (!it.request) continue;
      const r = typeof it.request === "string" ? { method: "GET", url: it.request } : it.request;
      const headers = enabled(r.header).map(h => [h.key, h.value ?? ""]);
      const body = bodyOf(r.body, headers);
      const a = authHeader(auth);
      if (a && !headers.some(([k]) => k.toLowerCase() === a[0].toLowerCase())) headers.push(a);
      requests.push({ name: `${prefix}${it.name ?? ""}`.trim(), method: (r.method ?? "GET").toUpperCase(), url: urlOf(r.url), headers, body });
    }
  };
  walk(col.item, "", col.auth);
  const vars = enabled(col.variable).map(v => `@${v.key} = ${v.value ?? ""}`);
  let text = vars.length ? `${vars.join("\n")}\n` : "";
  for (const req of requests) text = appendRequest(text, req);
  return { name: col.info.name ?? "postman", text, count: requests.length };
}
