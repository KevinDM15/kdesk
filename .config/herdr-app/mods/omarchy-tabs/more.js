// The tab bar's "More" list: Files, Changes and Notes stay as buttons (with the GitHub account); the other side
// panels and the HTTP/DB tabs go in a popup list (omarchy-tabs-more). Pure, so it can be tested alone. A new module in
// the folder, so a mod update does not overwrite it; main.js only imports it (reapply.py).

export const PINNED = ["files", "changes", "notes"];

const PANELS = [
  { id: "graph", label: "Graph", hint: "Commit history", tint: "ansi5", icon: "mods/omarchy-tabs/icons/graph.svg" },
  { id: "prs", label: "PRs", hint: "Pull requests", tint: "ansi2", icon: "mods/omarchy-tabs/icons/prs.svg" },
  { id: "ports", label: "Ports", hint: "Listening ports", tint: "ansi6", icon: "mods/omarchy-tabs/icons/ports.svg" },
  { id: "docker", label: "Docker", hint: "Containers and images", tint: "ansi4", icon: "mods/omarchy-tabs/icons/docker.svg" },
];
const TABS = [
  { id: "http", mod: "omarchy-http", label: "HTTP", hint: "API requests", tint: "ansi3", icon: "mods/omarchy-tabs/icons/http.svg" },
  { id: "db", mod: "omarchy-db", label: "DB", hint: "SQL queries", tint: "ansi1", icon: "mods/omarchy-tabs/icons/db.svg" },
];

// enabled: the panels this space can show; shownPanel: the open one (null when the panel is closed).
export function moreItems({ enabled, shownPanel, space, panes }) {
  const tabs = space?.tabs ?? [];
  const panels = PANELS.filter(p => enabled.includes(p.id) && !PINNED.includes(p.id))
    .map(p => ({ ...p, kind: "panel", on: shownPanel === p.id }));
  const modTabs = TABS.map(m => {
    const pane = panes.find(p => p.mod === m.mod && tabs.some(t => t.id === p.tab));
    return { ...m, kind: "tab", space: space?.id ?? null, tab: pane?.tab ?? null,
      on: Boolean(pane && tabs.find(t => t.id === pane.tab)?.active) };
  });
  return [...panels, ...modTabs];
}

// What picking an item runs: [command, args] pairs, in order.
export function moreCommands(item) {
  if (item.kind === "panel")
    return item.on ? [["layout.hide", { id: "panel" }]]
      : [["layout.select", { stack: "panel-body", child: item.id }], ["layout.show", { id: "panel" }]];
  return item.tab ? [["tab.select", { id: item.tab }]]
    : [["tab.new", { name: item.label, space: item.space, mod: item.mod, props: { space: item.space } }]];
}
