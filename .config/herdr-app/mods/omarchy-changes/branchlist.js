// Pure logic of the branch menu (no host imports, so it can be tested alone).
// A new module in the folder, so a mod update does not overwrite it.
export const MAX_RECENT = 5;

// `git for-each-ref --format=%(refname) refs/heads refs/remotes` -> the names to list, in that order: local branches
// and remote-only ones by short name (`git switch` creates the tracking branch). `local`: those that exist here.
export function parseRefs(stdout) {
  const names = new Set(), local = new Set();
  for (const ref of stdout.split("\n").filter(Boolean)) {
    const here = ref.startsWith("refs/heads/");
    const name = here ? ref.slice(11) : ref.split("/").slice(3).join("/");
    if (!name || name === "HEAD") continue;
    names.add(name);
    if (here) local.add(name);
  }
  return { names: [...names], local };
}

// `git reflog show --format=%gs HEAD` (newest first) -> the local branches last used, without the current one.
export function recentBranches(reflog, local, current) {
  const out = [];
  for (const line of reflog.split("\n")) {
    const move = /^checkout: moving from (\S+) to (\S+)$/.exec(line);
    if (!move) continue;
    for (const name of [move[2], move[1]])
      if (out.length < MAX_RECENT && name !== current && local.has(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

// Names containing every word of the query, ignoring case.
export function matching(names, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return names.filter(name => words.every(word => name.toLowerCase().includes(word)));
}
