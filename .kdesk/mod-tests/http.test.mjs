// The HTTP panel's .http files: the format of VS Code REST Client and JetBrains HTTP Client.
import test from "node:test";
import assert from "node:assert/strict";
import { parseHttp, resolve, writeRequest, appendRequest } from "../../.config/herdr-app/mods/omarchy-http/httpfile.js";

const FILE = `@base = http://localhost:3000
@token = abc

### List users
GET {{base}}/users?page=1
Accept: application/json
Authorization: Bearer {{token}}

### Create a user
# @name create
POST {{base}}/users HTTP/1.1
Content-Type: application/json

{
  "name": "Ana"
}

###
https://example.com/health
`;

test("requests, their names, headers and bodies", () => {
  const { vars, requests } = parseHttp(FILE);
  assert.deepEqual(vars, { base: "http://localhost:3000", token: "abc" });
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[0], { name: "List users", method: "GET", url: "{{base}}/users?page=1",
    headers: [["Accept", "application/json"], ["Authorization", "Bearer {{token}}"]], body: "", lines: [3, 7] });
  assert.equal(requests[1].name, "Create a user");
  assert.equal(requests[1].method, "POST");
  assert.equal(requests[1].url, "{{base}}/users");
  assert.equal(requests[1].body, '{\n  "name": "Ana"\n}');
  assert.deepEqual(requests[2], { name: "", method: "GET", url: "https://example.com/health", headers: [], body: "", lines: [17, 19] });
});

test("variables fill {{name}}, also inside other variables; unknown ones stay", () => {
  const vars = { base: "http://x", api: "{{base}}/v1" };
  assert.equal(resolve("{{api}}/users {{missing}}", vars), "http://x/v1/users {{missing}}");
});

test("a request is written back in place, the rest of the file untouched", () => {
  const { requests } = parseHttp(FILE);
  const changed = writeRequest(FILE, requests[0], { ...requests[0], url: "{{base}}/users?page=2", headers: [["Accept", "*/*"]] });
  const again = parseHttp(changed);
  assert.equal(again.requests[0].url, "{{base}}/users?page=2");
  assert.deepEqual(again.requests[0].headers, [["Accept", "*/*"]]);
  assert.equal(again.requests[1].body, '{\n  "name": "Ana"\n}');
  assert.equal(again.requests.length, 3);
  assert.ok(changed.startsWith("@base = http://localhost:3000\n"));
});

test("a new request is added at the end, in the same format", () => {
  const text = appendRequest("", { name: "Ping", method: "POST", url: "http://x/ping", headers: [["X-A", "1"]], body: '{"a":1}' });
  assert.equal(text, '### Ping\nPOST http://x/ping\nX-A: 1\n\n{"a":1}\n');
  const both = appendRequest(text, { name: "", method: "GET", url: "http://x", headers: [], body: "" });
  assert.equal(parseHttp(both).requests.length, 2);
});

test("comments and an empty file", () => {
  assert.deepEqual(parseHttp("").requests, []);
  const { requests } = parseHttp("# just a note\n// another\nGET http://x\n");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "http://x");
});

import { curlArgs, parseResponse, prettyBody } from "../../.config/herdr-app/mods/omarchy-http/curl.js";

test("curl gets the method, headers and body as separate arguments, never inside a shell string", () => {
  const [sh, args] = curlArgs({ method: "POST", url: "http://x/a b", headers: [["X-A", "1; rm -rf /"]], body: '{"a":"$(id)"}' });
  assert.equal(sh, "sh");
  assert.equal(args[0], "-c");
  assert.ok(!args[1].includes("rm -rf"));
  assert.deepEqual(args.slice(2), ["sh", "POST", "http://x/a b", '{"a":"$(id)"}', "-H", "X-A: 1; rm -rf /"]);
});

test("a response: status, time, size, headers and body", () => {
  const stdout = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nX-Id: 7\r\n\r\n{\"ok\":true}";
  const r = parseResponse({ code: 0, stdout, stderr: "200 0.123456 11" });
  assert.deepEqual(r, { ok: true, status: 200, reason: "OK", ms: 123, size: 11, headers: [["Content-Type", "application/json"], ["X-Id", "7"]],
    body: '{"ok":true}', type: "application/json" });
});

test("an interim 100 Continue is skipped; HTTP/2 has no reason text", () => {
  const stdout = "HTTP/1.1 100 Continue\r\n\r\nHTTP/2 201\r\ncontent-type: text/plain\r\n\r\ncreated";
  const r = parseResponse({ code: 0, stdout, stderr: "201 0.05 7" });
  assert.equal(r.status, 201);
  assert.equal(r.reason, "");
  assert.equal(r.body, "created");
  assert.equal(r.type, "text/plain");
});

test("a request that never got an answer says why", () => {
  const r = parseResponse({ code: 7, stdout: "", stderr: "curl: (7) Failed to connect to localhost port 9 after 0 ms: Couldn't connect to server\n000 0.001 0" });
  assert.equal(r.ok, false);
  assert.match(r.error, /Failed to connect to localhost port 9/);
});

test("JSON is shown indented; anything else as it came", () => {
  assert.deepEqual(prettyBody('{"a":[1,2]}', "application/json; charset=utf-8"), { text: '{\n  "a": [\n    1,\n    2\n  ]\n}', language: "json" });
  assert.deepEqual(prettyBody("<p>hi</p>", "text/html"), { text: "<p>hi</p>", language: "html" });
  assert.deepEqual(prettyBody("not json {", "application/json"), { text: "not json {", language: "json" });
  assert.deepEqual(prettyBody("plain", ""), { text: "plain", language: "text" });
});

test("a real round trip through curl: the server gets the method, headers and body as typed", async () => {
  const http = await import("node:http");
  const { execFile } = await import("node:child_process");
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", c => { body += c; });
    req.on("end", () => {
      res.writeHead(201, { "Content-Type": "application/json", "X-Seen": req.headers["x-a"] ?? "" });
      res.end(JSON.stringify({ method: req.method, url: req.url, body }));
    });
  });
  await new Promise(ok => server.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${server.address().port}/users?q=a b`.replace(" ", "%20");
  const body = '{"name":"Ana $(id) `x` \\"q\\""}';
  const [cmd, args] = curlArgs({ method: "POST", url, headers: [["X-A", "1; echo hacked"], ["Content-Type", "application/json"]], body });
  const r = await new Promise(ok => execFile(cmd, args, (err, stdout, stderr) => ok({ code: err ? err.code ?? 1 : 0, stdout, stderr })));
  server.close();
  const res = parseResponse(r);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.status, 201);
  assert.deepEqual(JSON.parse(res.body), { method: "POST", url: "/users?q=a%20b", body });
  assert.equal(res.headers.find(([k]) => k.toLowerCase() === "x-seen")[1], "1; echo hacked");
  assert.ok(res.ms >= 0);
});

import { headersText, parseHeaders, nextMethod, methodColor, shortSize, fileLabel } from "../../.config/herdr-app/mods/omarchy-http/ui.js";

test("headers go between the text box and the request both ways", () => {
  const list = [["Content-Type", "application/json"], ["Authorization", "Bearer a:b"]];
  assert.equal(headersText(list), "Content-Type: application/json\nAuthorization: Bearer a:b");
  assert.deepEqual(parseHeaders("Content-Type: application/json\n\n  Authorization:Bearer a:b \nno colon\n:empty"), list);
});

test("the method button goes round the methods; each has its colour", () => {
  assert.equal(nextMethod("GET"), "POST");
  assert.equal(nextMethod("OPTIONS"), "GET");
  assert.equal(nextMethod("weird"), "GET");
  const t = { muted: "grey" };
  assert.equal(methodColor("GET", t), "#49cc90");
  assert.equal(methodColor("DELETE", t), "#f93e3e", "red in every theme, even an all-green one");
  assert.equal(methodColor("HEAD", t), "grey");
});

test("sizes and file names read well", () => {
  assert.equal(shortSize(512), "512 B");
  assert.equal(shortSize(2048), "2.0 KB");
  assert.equal(shortSize(3 * 1048576), "3.0 MB");
  assert.equal(fileLabel("/p/app/api/users.http", "/p/app"), "api/users.http");
  assert.equal(fileLabel("/elsewhere/x.http", "/p/app"), "x.http");
});

import { removeRequest } from "../../.config/herdr-app/mods/omarchy-http/httpfile.js";

test("a request is removed with its blank lines; the others and the variables stay", () => {
  const { requests } = parseHttp(FILE);
  const out = removeRequest(FILE, requests[1]);
  const again = parseHttp(out);
  assert.deepEqual(again.requests.map(r => r.name), ["List users", ""]);
  assert.equal(again.vars.base, "http://localhost:3000");
  assert.ok(!out.includes("Ana"));
  assert.ok(!out.includes("\n\n\n"));
  assert.equal(parseHttp(removeRequest(out, again.requests[0])).requests.length, 1);
});
