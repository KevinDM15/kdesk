// Merging another branch into the current one, for the Changes panel's Merge dialog: which branch to
// offer, a preview (incoming commits, files, conflicts) that touches nothing, then the merge itself.
// No herdr imports, so node can test it; exec has Herdr's (program, argv, {cwd, on}) shape.
import { READ, refName, gitError } from "./graph/git.js";

const git = (exec, ctx, args) => exec("git", args, { cwd: ctx.root, on: ctx.on });

// The remote's main branch first (origin/HEAD), then the usual names; never the branch you're on.
export function pickTarget(refs, originHead, current) {
  const ok = (r) => r && r !== current && refs.includes(r);
  return [originHead, "origin/main", "origin/master", "main", "master"].find(ok) ?? null;
}

// Local and remote branches, newest first, and what origin/HEAD points at.
export async function listRefs(exec, ctx) {
  const [r, head] = await Promise.all([
    git(exec, ctx, [...READ, "for-each-ref", "--sort=-committerdate", "--format=%(refname:short)", "refs/heads", "refs/remotes"]),
    git(exec, ctx, [...READ, "symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"]),
  ]);
  if (r.code !== 0) throw new Error(gitError(r));
  const refs = r.stdout.split("\n").map((s) => s.trim()).filter((s) => refName(s) && !s.endsWith("/HEAD") && s !== "origin");
  return { refs, originHead: head.code === 0 ? head.stdout.trim() : null };
}

// Tracked changes only: untracked files don't stop a merge unless git would overwrite them, and git says so.
async function isDirty(exec, ctx) {
  const r = await git(exec, ctx, [...READ, "status", "--porcelain", "--untracked-files=no"]);
  if (r.code !== 0) throw new Error(gitError(r));
  return r.stdout.trim() !== "";
}

// What merging `ref` would bring, worked out without touching the branch, the index or the files.
export async function preview(exec, ctx, ref) {
  if (!refName(ref)) throw new Error("Invalid branch name");
  const range = `HEAD..${ref}`;
  const [count, log, files, tree, dirty] = await Promise.all([
    git(exec, ctx, [...READ, "rev-list", "--count", range]),
    git(exec, ctx, [...READ, "log", "-n", "30", "--no-decorate", "--format=%h%x09%s", range]),
    git(exec, ctx, [...READ, "diff", "--name-status", "--no-renames", `HEAD...${ref}`]),
    git(exec, ctx, [...READ, "merge-tree", "--write-tree", "--name-only", "--no-messages", "HEAD", ref]),
    isDirty(exec, ctx),
  ]);
  for (const r of [count, log, files]) if (r.code !== 0) throw new Error(gitError(r));
  // merge-tree: exit 0 clean, 1 conflicts (the tree id, then the conflicted paths); else unknown.
  const conflicts = tree.code === 1 ? tree.stdout.split("\n").slice(1).map((s) => s.trim()).filter(Boolean) : tree.code === 0 ? [] : null;
  return {
    count: Number(count.stdout.trim()) || 0,
    commits: log.stdout.split("\n").filter(Boolean).map((l) => { const [hash, ...s] = l.split("\t"); return { hash, subject: s.join("\t") }; }),
    files: files.stdout.split("\n").filter(Boolean).map((l) => { const [status, ...p] = l.split("\t"); return { status: status[0], path: p.join("\t") }; }),
    conflicts,
    dirty,
  };
}

// Whether a merge is stopped half-way, and the files still in conflict.
export async function mergeState(exec, ctx) {
  const head = await git(exec, ctx, [...READ, "rev-parse", "-q", "--verify", "MERGE_HEAD"]);
  if (head.code !== 0) return { merging: false, conflicts: [] };
  const u = await git(exec, ctx, [...READ, "diff", "--name-only", "--diff-filter=U"]);
  return { merging: true, conflicts: [...new Set(u.stdout.split("\n").filter(Boolean))] };
}

// Merges `ref` into the branch the preview was made on. {ok} or {ok: false, message, conflicts?}.
export async function startMerge(exec, ctx, ref) {
  if (!refName(ref)) return { ok: false, message: "Invalid branch name" };
  const [head, branch] = await Promise.all([
    git(exec, ctx, [...READ, "rev-parse", "-q", "--verify", "HEAD"]),
    git(exec, ctx, [...READ, "symbolic-ref", "-q", "--short", "HEAD"]),
  ]);
  if (head.stdout.trim() !== ctx.head || (branch.code === 0 ? branch.stdout.trim() : null) !== ctx.current) {
    return { ok: false, message: "The branch changed since this preview. Close the dialog and open it again." };
  }
  if (await isDirty(exec, ctx)) return { ok: false, message: "Commit or stash your changes first: git won't merge over them." };
  const r = await git(exec, ctx, ["merge", "--no-edit", ref]);
  if (r.code === 0) return { ok: true };
  const state = await mergeState(exec, ctx);
  if (state.merging && state.conflicts.length) return { ok: false, message: "The merge stopped: these files conflict.", conflicts: state.conflicts };
  return { ok: false, message: gitError(r) };
}

export async function abortMerge(exec, ctx) {
  const r = await git(exec, ctx, ["merge", "--abort"]);
  return r.code === 0 ? { ok: true } : { ok: false, message: gitError(r) };
}

// What arrived between two commits (a pull's before and after): its commits, newest first, and files.
export async function changesBetween(exec, ctx, from, to) {
  if (!/^[0-9a-f]{7,64}$|^HEAD$/.test(from) || !/^[0-9a-f]{7,64}$|^HEAD$/.test(to)) throw new Error("Invalid commit");
  const [log, files] = await Promise.all([
    git(exec, ctx, [...READ, "log", "-n", "30", "--no-decorate", "--format=%h%x09%s", `${from}..${to}`]),
    git(exec, ctx, [...READ, "diff", "--name-status", "--no-renames", from, to]),
  ]);
  for (const r of [log, files]) if (r.code !== 0) throw new Error(gitError(r));
  return {
    commits: log.stdout.split("\n").filter(Boolean).map((l) => { const [hash, ...s] = l.split("\t"); return { hash, subject: s.join("\t") }; }),
    files: files.stdout.split("\n").filter(Boolean).map((l) => { const [status, ...p] = l.split("\t"); return { status: status[0], path: p.join("\t") }; }),
  };
}
