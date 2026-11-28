// The GitHub account button of the tab bar: which accounts gh has and which one is active.
import test from "node:test";
import assert from "node:assert/strict";
import { parseHosts, switchArgs, accountLabel } from "../../.config/herdr-app/mods/omarchy-tabs/ghaccount.js";

const HOSTS = `github.com:
    git_protocol: https
    users:
        hubot:
        octocat:
            oauth_token: gho_never_read
    user: octocat
ghe.example.com:
    users:
        alice:
    user: alice
`;

test("every account of every host, the active one marked, no tokens kept", () => {
  const accounts = parseHosts(HOSTS);
  assert.deepEqual(accounts, [
    { host: "github.com", login: "hubot", active: false },
    { host: "github.com", login: "octocat", active: true },
    { host: "ghe.example.com", login: "alice", active: true },
  ]);
  assert.ok(!JSON.stringify(accounts).includes("gho_"));
});

test("an older file with one user and no users list still gives that account", () => {
  assert.deepEqual(parseHosts("github.com:\n    oauth_token: x\n    user: bob\n"), [{ host: "github.com", login: "bob", active: true }]);
});

test("no file or no accounts: nothing to show", () => {
  assert.deepEqual(parseHosts(""), []);
  assert.deepEqual(parseHosts(null), []);
});

test("switching asks gh for that host and user", () => {
  assert.deepEqual(switchArgs({ host: "github.com", login: "hubot" }), ["auth", "switch", "--hostname", "github.com", "--user", "hubot"]);
});

test("the bar names the github.com account alone, other hosts with their host", () => {
  const accounts = parseHosts(HOSTS);
  assert.equal(accountLabel(accounts), "octocat");
  assert.equal(accountLabel(accounts.filter(a => a.host !== "github.com")), "alice (ghe.example.com)");
  assert.equal(accountLabel([]), null);
});
