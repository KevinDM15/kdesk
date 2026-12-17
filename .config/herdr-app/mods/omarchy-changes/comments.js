// Comments on a diff's lines, sent to an agent as one message. This file is the logic; commentbar.js draws it.

// A removed line is numbered in the old file, every other one in the new file.
const sideOf = (row) => (row.kind === "-" ? "old" : "new");
export const idOf = (path, row) => `${path}:${sideOf(row)}:${row.number}`;
export const canComment = (row) => row.number !== undefined && ["+", "-", " "].includes(row.kind);

export function commentFor(path, row, text) {
  if (!canComment(row)) return null;
  return { id: idOf(path, row), path, line: row.number, side: sideOf(row), code: row.text.trim().slice(0, 200), text: text.trim() };
}

export const drop = (list, id) => list.filter((c) => c.id !== id);

// One comment per line: a new one replaces it, an empty one removes it.
export const put = (list, comment) => (comment.text ? [...drop(list, comment.id), comment] : drop(list, comment.id));

export const sorted = (list) => [...list].sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.side.localeCompare(b.side));

export function message(list) {
  const blocks = sorted(list).map((c, i) => [
    `${i + 1}. ${c.path}:${c.line}${c.side === "old" ? " (removed line, number in the old file)" : ""}`,
    `   > ${c.code}`,
    ...c.text.split("\n").map((line) => `   ${line}`),
  ].join("\n"));
  return ["Review comments on the uncommitted changes:", ...blocks].join("\n\n");
}

// The space's agents: the focused one first, then the most recently active.
export const targets = (agents, space) =>
  agents.filter((a) => a.space === space).sort((a, b) => Number(b.focused) - Number(a.focused) || b.seq - a.seq);
