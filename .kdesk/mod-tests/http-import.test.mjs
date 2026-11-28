// Importing into the HTTP panel: a pasted curl command, a Postman collection (v2.1).
import test from "node:test";
import assert from "node:assert/strict";
import { fromCurl, fromPostman } from "../../.config/herdr-app/mods/omarchy-http/importers.js";
import { parseHttp } from "../../.config/herdr-app/mods/omarchy-http/httpfile.js";

test("a curl command copied from a browser", () => {
  const req = fromCurl(`curl 'https://api.example.com/v1/users?page=2' \\
  -H 'accept: application/json' \\
  -H "Authorization: Bearer abc" \\
  --data-raw $'{"name":"Ana","note":"it\\'s"}' \\
  --compressed`);
  assert.deepEqual(req, { name: "", method: "POST", url: "https://api.example.com/v1/users?page=2",
    headers: [["accept", "application/json"], ["Authorization", "Bearer abc"]], body: '{"name":"Ana","note":"it\'s"}' });
});

test("explicit method, user and cookie, flags that change nothing", () => {
  const req = fromCurl("curl -sSL -k -X DELETE --url http://x/items/7 -u ana:secret -b 'sid=1' -i");
  assert.equal(req.method, "DELETE");
  assert.equal(req.url, "http://x/items/7");
  assert.deepEqual(req.headers, [["Authorization", `Basic ${Buffer.from("ana:secret").toString("base64")}`], ["Cookie", "sid=1"]]);
  assert.equal(req.body, "");
});

test("GET by default; -G puts the data in the URL", () => {
  assert.equal(fromCurl("curl example.com").method, "GET");
  assert.equal(fromCurl("curl example.com").url, "example.com");
  const g = fromCurl("curl -G http://x/search -d q=herdr -d page=1");
  assert.equal(g.method, "GET");
  assert.equal(g.url, "http://x/search?q=herdr&page=1");
  assert.equal(g.body, "");
});

test("not a curl command", () => {
  assert.equal(fromCurl("wget http://x"), null);
  assert.equal(fromCurl(""), null);
  assert.equal(fromCurl("curl -H 'a: b'"), null, "no URL");
});

const COLLECTION = {
  info: { name: "Shop API", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
  variable: [{ key: "base", value: "http://localhost:3000" }],
  auth: { type: "bearer", bearer: [{ key: "token", value: "{{token}}" }] },
  item: [
    { name: "Users", item: [
      { name: "List", request: { method: "GET", header: [{ key: "Accept", value: "application/json" }, { key: "X-Off", value: "1", disabled: true }],
        url: { raw: "{{base}}/users?page=1" } } },
      { name: "Create", request: { method: "POST", header: [], url: "{{base}}/users",
        body: { mode: "raw", raw: "{\n  \"name\": \"Ana\"\n}", options: { raw: { language: "json" } } } } },
    ] },
    { name: "Login", request: { method: "POST", auth: { type: "basic", basic: [{ key: "username", value: "ana" }, { key: "password", value: "pw" }] },
      url: { raw: "{{base}}/login" }, body: { mode: "urlencoded", urlencoded: [{ key: "a", value: "1 2" }, { key: "b", value: "x", disabled: true }] } } },
    { name: "Public", request: { method: "GET", auth: { type: "noauth" }, url: "{{base}}/health" } },
  ],
};

test("a Postman collection becomes one .http file: folders, variables, auth, bodies", () => {
  const { name, text } = fromPostman(JSON.stringify(COLLECTION));
  assert.equal(name, "Shop API");
  const { vars, requests } = parseHttp(text);
  assert.deepEqual(vars, { base: "http://localhost:3000" });
  assert.deepEqual(requests.map(r => `${r.method} ${r.name}`), ["GET Users / List", "POST Users / Create", "POST Login", "GET Public"]);
  assert.deepEqual(requests[0].headers, [["Accept", "application/json"], ["Authorization", "Bearer {{token}}"]], "disabled headers left out; collection auth inherited");
  assert.equal(requests[1].url, "{{base}}/users");
  assert.deepEqual(requests[1].headers, [["Content-Type", "application/json"], ["Authorization", "Bearer {{token}}"]]);
  assert.equal(requests[1].body, '{\n  "name": "Ana"\n}');
  assert.deepEqual(requests[2].headers, [["Content-Type", "application/x-www-form-urlencoded"], ["Authorization", `Basic ${Buffer.from("ana:pw").toString("base64")}`]]);
  assert.equal(requests[2].body, "a=1%202");
  assert.deepEqual(requests[3].headers, [], "noauth overrides the collection's");
});

test("not a Postman collection", () => {
  assert.throws(() => fromPostman("{}"), /Postman collection/);
  assert.throws(() => fromPostman("not json"), /JSON/);
});
