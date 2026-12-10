// The tab bar keeps Files, Changes and Notes as buttons; the other panels and the HTTP/DB tabs go in a "More" list.
import test from "node:test";
import assert from "node:assert/strict";
import { PINNED, moreItems, moreCommands } from "../../.config/herdr-app/mods/omarchy-tabs/more.js";

const space = { id: "s1", tabs: [{ id: "t1", active: false }, { id: "t2", active: true }] };

test("pinned panels stay out of the list, the rest keep their order", () => {
  assert.deepEqual(PINNED, ["files", "changes", "notes"]);
  const items = moreItems({ enabled: ["files", "changes", "graph", "prs", "ports", "docker", "notes"], shownPanel: null, space, panes: [] });
  assert.deepEqual(items.map(i => i.id), ["graph", "prs", "ports", "docker", "http", "db"]);
});

test("panels the space can't show are left out (no git: no Graph or PRs)", () => {
  const items = moreItems({ enabled: ["files", "ports", "docker", "notes"], shownPanel: null, space, panes: [] });
  assert.deepEqual(items.map(i => i.id), ["ports", "docker", "http", "db"]);
});

test("the open panel and the shown DB tab are marked on", () => {
  const panes = [{ mod: "omarchy-db", tab: "t2" }, { mod: "omarchy-http", tab: "t1" }];
  const items = moreItems({ enabled: ["ports"], shownPanel: "ports", space, panes });
  assert.deepEqual(items.filter(i => i.on).map(i => i.id), ["ports", "db"]);
  assert.equal(items.find(i => i.id === "http").tab, "t1");
});

test("a panel opens in the side panel, or closes when it is the open one", () => {
  assert.deepEqual(moreCommands({ kind: "panel", id: "docker", on: false }),
    [["layout.select", { stack: "panel-body", child: "docker" }], ["layout.show", { id: "panel" }]]);
  assert.deepEqual(moreCommands({ kind: "panel", id: "docker", on: true }), [["layout.hide", { id: "panel" }]]);
});

test("HTTP and DB go to their tab, or open one", () => {
  assert.deepEqual(moreCommands({ kind: "tab", mod: "omarchy-db", label: "DB", tab: "t2", space: "s1" }), [["tab.select", { id: "t2" }]]);
  assert.deepEqual(moreCommands({ kind: "tab", mod: "omarchy-db", label: "DB", tab: null, space: "s1" }),
    [["tab.new", { name: "DB", space: "s1", mod: "omarchy-db", props: { space: "s1" } }]]);
});
