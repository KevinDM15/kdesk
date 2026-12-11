// Spoken notices: when an agent finishes or needs the person, say which task and where.
// Pure: the toolbar keeps the last states and hands the phrases to `say`.

const MAX_TASK = 45;

// The task as a short phrase: the terminal's title without its status glyphs,
// or the tab's name when the title is only the program's name.
function task(a) {
  const title = (a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  const text = title && title !== a.program?.name ? title : (a.tab_name ?? "una tarea");
  if (text.length <= MAX_TASK) return text;
  return text.slice(0, MAX_TASK).replace(/\s+\S*$/, "");
}

function phrase(a) {
  if (a.status === "done") return `Listo, señor. Terminé ${task(a)}, en ${a.space_name}. Revísalo cuando puedas.`;
  return `Señor, te necesito en ${a.space_name}: ${task(a)}.`;
}

// prev: Map address → status from the last look (null: first look, which only learns).
// Returns the new map and the phrases for agents that just became done or blocked.
export function voiceChanges(prev, agents) {
  const next = new Map(agents.map(a => [a.address, a.status]));
  if (!prev) return { next, speak: [] };
  const speak = agents
    .filter(a => (a.status === "done" || a.status === "blocked") && prev.get(a.address) !== a.status)
    .map(phrase);
  return { next, speak };
}
