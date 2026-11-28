// File operations for the Files panel's context menu: rename, create, duplicate and move to the Trash.
// Pure logic around an injected `exec(cmd, args, opts)` so it can be tested outside Herdr. Every path goes to the
// programs as an argument (never inside a shell string), and every operation is confined to `root`, the folder the
// panel shows: a path whose real location is outside it (a `..`, a symlink) is refused, and so is anything in `.git`.
// Each function returns null on success or a short error message.

export const baseName = p => p.slice(p.lastIndexOf("/") + 1);
export const dirName = p => p.slice(0, p.lastIndexOf("/")) || "/";
export const inGit = p => /(^|\/)\.git(\/|$)/.test(p);
export const badSegment = s => !s || s === "." || s === ".." || /[\0\r\n]/.test(s) || s.length > 255;

// "name.ext" -> "name copy.ext", "name" -> "name copy", ".env" -> ".env copy"
export function copyName(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} copy${name.slice(dot)}` : `${name} copy`;
}

// Foundation's own "move to Trash": what Finder calls (Put Back works), without asking for Finder access.
const TRASH_JXA = `ObjC.import("Foundation");
function run(argv) {
  const url = $.NSURL.fileURLWithPath(argv[0]);
  const err = Ref();
  const ok = $.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError(url, null, err);
  if (!ok) throw new Error(ObjC.unwrap(err[0].localizedDescription));
  return "ok";
}`;

// Several selected items: drop duplicates and anything inside another selected folder (the folder's own move covers it).
export function topLevel(paths) {
  const all = [...new Set(paths)];
  return all.filter(p => !all.some(q => q !== p && p.startsWith(q + "/")));
}

// The Trash on a Linux machine (an ssh server): `gio trash` or `trash-put` when installed, otherwise the FreeDesktop
// layout by hand (~/.local/share/Trash/files + info/*.trashinfo), which file managers can restore from.
const TRASH_LINUX = `p=$1
if command -v gio >/dev/null 2>&1 && gio trash -- "$p" 2>/dev/null; then exit 0; fi
if command -v trash-put >/dev/null 2>&1 && trash-put -- "$p" 2>/dev/null; then exit 0; fi
base=\${XDG_DATA_HOME:-$HOME/.local/share}/Trash
mkdir -p "$base/files" "$base/info" || exit 1
name=$(basename -- "$p"); dest="$base/files/$name"; n=1
while [ -e "$dest" ] || [ -L "$dest" ]; do dest="$base/files/$name.$n"; n=$((n+1)); done
tname=$(basename -- "$dest")
enc=$(printf %s "$p" | sed -e 's/%/%25/g' -e 's/ /%20/g')
printf '[Trash Info]\\nPath=%s\\nDeletionDate=%s\\n' "$enc" "$(date +%Y-%m-%dT%H:%M:%S)" > "$base/info/$tname.trashinfo" || exit 1
mv -- "$p" "$dest" || { rm -f "$base/info/$tname.trashinfo"; exit 1; }`;

export function makeOps(exec) {
  const sh = (script, ...args) => exec("sh", ["-c", script, "_", ...args], { timeout: 20000 });
  let mac;                                                  // is this machine macOS? asked once, on the machine the ops run on
  const isMac = async () => (mac ??= (await exec("uname", ["-s"], { timeout: 10000 }).catch(() => null))?.stdout?.trim() === "Darwin");
  const home = async () => (await sh('printf %s "$HOME"')).stdout.trim();
  const realDir = async p => { const r = await sh('cd "$1" 2>/dev/null && pwd -P', p); return r.code === 0 ? r.stdout.trim() : null; };
  const exists = async p => (await sh('test -e "$1" || test -L "$1"', p)).code === 0;
  const inside = async (root, dir) => {
    const [r, d] = await Promise.all([realDir(root), realDir(dir)]);
    return Boolean(r && d && (d === r || d.startsWith(r + "/")));
  };
  const first = r => (r?.stderr ?? "").trim().split("\n")[0];

  // The item must live inside the root, must not be the root itself, and must not be part of .git.
  async function guard(root, abs) {
    if (!abs || !abs.startsWith("/")) return "Invalid path";
    if (inGit(abs)) return "Cannot change files inside .git";
    if (!(await inside(root, dirName(abs)))) return "Outside the folder shown in the panel";
    if (!(await exists(abs))) return "That item no longer exists";
    const [r, a] = await Promise.all([realDir(root), realDir(abs)]);
    if (r && a && r === a) return "Cannot change the folder itself";
    return null;
  }

  async function rename(root, abs, name) {
    const bad = await guard(root, abs); if (bad) return bad;
    if (name.includes("/") || badSegment(name)) return "Invalid name";
    const dest = `${dirName(abs)}/${name}`;
    if (name === baseName(abs)) return "That is already its name";
    const caseOnly = name.toLowerCase() === baseName(abs).toLowerCase();   // case-insensitive volume: go through a temp name
    if (!caseOnly && (await exists(dest))) return "That name already exists";
    if (caseOnly) {
      const tmp = `${dirName(abs)}/.rename-${Date.now().toString(36)}.tmp`;
      const a = await exec("mv", ["-n", "--", abs, tmp]); if (a.code !== 0) return first(a) || "Could not rename";
      const b = await exec("mv", ["-n", "--", tmp, dest]); return b.code === 0 ? null : (first(b) || "Could not rename");
    }
    const r = await exec("mv", ["-n", "--", abs, dest]);
    return r.code === 0 && (await exists(dest)) && !(await exists(abs)) ? null : (first(r) || "Could not rename");
  }

  // `name` may be a relative path with folders ("src/new/file.ts"); the folders are created as needed.
  async function create(root, dir, name, folder) {
    if (inGit(`${dir}/x`)) return "Cannot create anything inside .git";
    if (!(await inside(root, dir))) return "Outside the folder shown in the panel";
    const parts = name.split("/");
    if (!parts.length || parts.some(badSegment)) return "Invalid name";
    if (parts.includes(".git")) return "Cannot create .git";
    const dest = `${dir}/${name}`;
    if (await exists(dest)) return "That name already exists";
    // A symlink in the path must not lead out of the root.
    for (let i = 1; i < parts.length; i++) {
      const p = `${dir}/${parts.slice(0, i).join("/")}`;
      if ((await exists(p)) && !(await inside(root, p))) return "That path leaves the folder shown in the panel";
    }
    const parent = dirName(dest);
    const m = await exec("mkdir", ["-p", "--", parent]); if (m.code !== 0) return first(m) || "Could not create the folder";
    if (!(await inside(root, parent))) return "That path leaves the folder shown in the panel";
    const r = folder ? await exec("mkdir", ["--", dest]) : await sh('set -C; : > "$1"', dest);
    return r.code === 0 ? null : (first(r) || "Could not create it");
  }

  async function duplicate(root, abs, name) {
    const bad = await guard(root, abs); if (bad) return bad;
    if (name.includes("/") || badSegment(name)) return "Invalid name";
    const dest = `${dirName(abs)}/${name}`;
    if (await exists(dest)) return "That name already exists";
    const r = await exec("cp", ["-R", "-n", "--", abs, dest]);
    return r.code === 0 && (await exists(dest)) ? null : (first(r) || "Could not duplicate");
  }

  async function trash(root, abs) {
    const bad = await guard(root, abs); if (bad) return bad;
    const r = (await isMac()) ? await exec("osascript", ["-l", "JavaScript", "-e", TRASH_JXA, abs], { timeout: 30000 })
      : await sh(TRASH_LINUX, abs);
    return r.code === 0 && !(await exists(abs)) ? null : (first(r).replace(/^.*execution error: /, "") || "Could not move it to the Trash");
  }

  // Each item goes through the same guard as a single one. A failure does not stop the rest: the result names what
  // stayed behind ("a.txt: reason; b.txt: reason") or is null when everything moved.
  async function trashMany(root, paths) {
    const failed = [];
    for (const p of topLevel(paths)) {
      const err = await trash(root, p);
      if (err) failed.push(`${baseName(p)}: ${err}`);
    }
    return failed.length ? failed.join("; ") : null;
  }

  // "a.txt" -> "a copy.txt", then "a copy 2.txt", "a copy 3.txt"... the first name not taken in `dir`.
  async function freeCopyName(dir, name) {
    const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    let cand = copyName(name), n = 2;
    while (await exists(`${dir}/${cand}`)) cand = `${stem} copy ${n++}${ext}`;
    return cand;
  }

  // Paste what was cut or copied (`clip`: {mode: "cut" | "copy", root, paths}) into `destDir`, which must be inside `root`
  // (the folder this panel shows). Each source is checked against the root it came from. Cut never overwrites: a name
  // that already exists there fails that item. Copy picks a free "name copy" name instead. A failure does not stop the
  // rest; the result names what stayed behind, or is null.
  async function paste(root, clip, destDir) {
    if (!clip?.paths?.length) return "Nothing to paste";
    if (inGit(`${destDir}/x`)) return "Cannot paste into .git";
    if (!(await inside(root, destDir))) return "Outside the folder shown in the panel";
    const failed = [], cut = clip.mode === "cut";
    for (const src of topLevel(clip.paths)) {
      const name = baseName(src), bad = await guard(clip.root, src);
      if (bad) { failed.push(`${name}: ${bad}`); continue; }
      if (destDir === src || destDir.startsWith(src + "/")) { failed.push(`${name}: Cannot paste a folder into itself`); continue; }
      let dest = `${destDir}/${name}`;
      if (cut) {
        if (dirName(src) === destDir) { failed.push(`${name}: Already in that folder`); continue; }
        if (await exists(dest)) { failed.push(`${name}: That name already exists there`); continue; }
        const r = await exec("mv", ["-n", "--", src, dest]);
        if (!(r.code === 0 && (await exists(dest)) && !(await exists(src)))) failed.push(`${name}: ${first(r) || "Could not move it"}`);
      } else {
        if (await exists(dest)) dest = `${destDir}/${await freeCopyName(destDir, name)}`;
        const r = await exec("cp", ["-R", "-n", "--", src, dest]);
        if (!(r.code === 0 && (await exists(dest)))) failed.push(`${name}: ${first(r) || "Could not copy it"}`);
      }
    }
    return failed.length ? failed.join("; ") : null;
  }

  // ---- git ----------------------------------------------------------------------------------------------------
  // Paths are absolute, inside `root`, never part of .git, and the root itself is not one of them. Whether they are
  // really in a repository is git's own answer (it refuses a path beyond a symlink or outside the work tree).
  async function gitCheck(root, paths) {
    if (!paths?.length) return "Nothing selected";
    for (const p of paths) {
      if (!p || !p.startsWith("/")) return "Invalid path";
      if (inGit(p)) return "Cannot change files inside .git";
      if (p === root || !p.startsWith(root + "/")) return "Outside the folder shown in the panel";
      if (!(await inside(root, dirName(p)))) return "Outside the folder shown in the panel";
    }
    return null;
  }

  async function stage(root, paths) {
    const bad = await gitCheck(root, paths); if (bad) return bad;
    const r = await exec("git", ["-C", root, "add", "--", ...paths], { timeout: 60000 });
    return r.code === 0 ? null : (first(r) || "git add failed");
  }

  // `git reset -- paths` works with or without a first commit (restore --staged needs one).
  async function unstage(root, paths) {
    const bad = await gitCheck(root, paths); if (bad) return bad;
    const r = await exec("git", ["-C", root, "reset", "-q", "--", ...paths], { timeout: 60000 });
    return r.code === 0 ? null : (first(r) || "git reset failed");
  }

  // Throws the working-tree changes of tracked files away (back to what is staged). Git cannot bring them back, so a
  // patch of exactly what is lost goes to `backupDir` first; if it cannot be written, nothing is discarded.
  // `onBackup(path)` is told where the patch went (not called when there was nothing to lose).
  async function discard(root, paths, backupDir, onBackup) {
    const bad = await gitCheck(root, paths); if (bad) return bad;
    const out = `${backupDir}/${new Date().toISOString().replace(/[:.]/g, "-")}.patch`;
    const m = await exec("mkdir", ["-p", "--", backupDir]); if (m.code !== 0) return "Could not save a backup: nothing was discarded";
    const b = await sh('root=$1; out=$2; shift 2; if git -C "$root" diff --quiet -- "$@"; then exit 3; fi; git -C "$root" diff --binary -- "$@" > "$out"', root, out, ...paths);
    if (b.code !== 0 && b.code !== 3) return "Could not save a backup: nothing was discarded";
    if (b.code === 0) onBackup?.(out);
    const r = await exec("git", ["-C", root, "checkout", "--", ...paths], { timeout: 60000 });
    return r.code === 0 ? null : (first(r) || "git checkout failed");
  }

  return { rename, create, duplicate, trash, trashMany, paste, stage, unstage, discard, home, exists, inside, guard };
}
