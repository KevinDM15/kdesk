// What the top bar's kdesk block shows, from one shell call (SCRIPT). Pure, so it can be tested alone.

// Prints `kdesk status` (one line per changed file), a `--` line, then how many saves are not pushed (empty with
// no upstream), then `local` when saves stay on this computer (the repository is not this person's: kdesk save
// keeps them here). Prints `missing` when kdesk is not set up on this machine.
export const SCRIPT = `k="$HOME/.kdesk/bin/kdesk"; g="$HOME/.kdesk.git"
[ -x "$k" ] && [ -f "$g/HEAD" ] || { echo missing; exit 0; }
"$k" status 2>/dev/null
echo --
git --git-dir="$g" rev-list --count '@{u}..HEAD' 2>/dev/null
if [ -f "$g/kdesk-local-only" ] && [ "$(cat "$g/kdesk-local-only")" = "$(git --git-dir="$g" config --get remote.origin.url)" ]; then echo local; fi`;

// What another computer saved and this one does not have yet; nothing without kdesk or its update command.
export const CHECK = 'k="$HOME/.kdesk/bin/kdesk"; [ -x "$k" ] || exit 0; "$k" update --check 2>/dev/null';
export const UPDATE = '"$HOME/.kdesk/bin/kdesk" update --yes';

export function parseUpdates(stdout) {
  return String(stdout ?? "").split("\n").map(line => /^(modified|new|deleted)\s+(.+?)( \(changed here\))?$/.exec(line))
    .filter(Boolean).map(([, kind, path, here]) => ({ kind: KIND[kind], path, here: Boolean(here) }));
}

// The updates after a look; null to keep what was known (offline). Any other refusal (saves on both sides) means
// there is nothing to offer, so saving is not hidden behind a button that cannot work.
export function checkedUpdates(r) {
  if (!r) return null;
  if (r.code === 0) return parseUpdates(r.stdout);
  return /could not reach/.test(r.stderr ?? "") ? null : [];
}

export function updateResult(r) {
  if (!r) return { ok: false, text: "kdesk did not answer" };
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  if (r.code === 0) return { ok: true, text: /^(Updated .*|Already up to date\.)$/m.exec(out)?.[1] ?? "Updated" };
  const why = out.split("\n").filter(line => /^(error|warning):/.test(line)).slice(-4);
  return { ok: false, text: why.join("\n") || "The update failed" };
}

const CHANGE = /^(modified|new|deleted)\s/;

export function parseState(stdout) {
  const text = String(stdout ?? "");
  if (!text.includes("\n--\n") && !text.startsWith("--\n")) return { ready: false, changes: 0, ahead: 0 };
  const [status, rest] = text.split(/^--$/m);
  const changes = status.split("\n").filter(line => CHANGE.test(line)).length;
  const after = rest.split("\n").map(line => line.trim());
  const ahead = Number.parseInt(after[1], 10) || 0;
  return { ready: true, changes, ahead, local: after.includes("local") };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// null: nothing to show (kdesk is not set up here).
// `updates`: how many files another computer saved. Updating comes before saving, so the two do not drift apart.
export function view({ ready, changes, ahead, local }, updates = 0) {
  if (!ready) return null;
  if (updates) return { text: plural(updates, "update", "updates"), tone: "warn", update: true };
  if (changes) return { text: plural(changes, "change", "changes"), tone: "warn", save: true };
  if (local && ahead) return { text: "saved locally", tone: "ok", save: false };
  if (ahead) return { text: `${ahead} not pushed`, tone: "warn", save: true };
  return { text: "saved", tone: "ok", save: false };
}

// The Save dialog: the changed files from `kdesk status` (SCRIPT's first part), as git letters.
const KIND = { modified: "M", new: "A", deleted: "D" };
export function parseFiles(stdout) {
  const [status] = String(stdout ?? "").split(/^--$/m);
  return status.split("\n").map(line => /^(modified|new|deleted)\s+(.+)$/.exec(line)).filter(Boolean)
    .map(([, kind, path]) => ({ kind: KIND[kind], path }));
}

// Saves with the message ($1; empty: kdesk's dated one) and pushes. kdesk still runs its secret guard.
export const SAVE = '"$HOME/.kdesk/bin/kdesk" save --yes --push ${1:+"$1"}';

// What happened, in one line; on a refusal, kdesk's own lines that say why.
export function saveResult(r) {
  if (!r) return { ok: false, text: "kdesk did not answer" };
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  const pushed = /^To \S+/m.test(out);
  if (r.code === 0) {
    if (/^Saved on this computer, not pushed/m.test(out)) return { ok: true, text: "Saved on this computer, not pushed: sign in to GitHub" };
    if (/^Saved on this computer\./m.test(out)) return { ok: true, text: "Saved on this computer" };
    const saved = /^Saved: /m.test(r.stdout ?? "");
    return { ok: true, text: saved ? (pushed ? "Saved and pushed" : "Saved") : pushed ? "Pushed" : "Nothing to save" };
  }
  const why = out.split("\n").filter(line => /^(error|secret|warning):|^\s*\S+:\d+ /.test(line)).slice(-4);
  return { ok: false, text: why.join("\n") || out.trim().split("\n").slice(-3).join("\n") || "The save failed" };
}

export const ROWS = 8;
export const dialogHeight = files => 214 + Math.min(Math.max(files, 1), ROWS) * 22;

// A conventional commit message from the changed files (the dialog's Generate button), made here from the paths
// alone: instant, offline, nothing is sent anywhere. One area: its files by name; several: the areas.
const SPECIAL = { ci: "ci", docs: "docs", tests: "test" };
const HERDR = { layouts: "layout", themes: "themes", backgrounds: "backgrounds", tools: "tools",
  "keys.json": "keys", "settings.json": "settings", "programs.json": "programs" };
const MAX = 3;

function areaOf(path) {
  const p = path.split("/");
  if (p[0] === ".github") return p[1] === "workflows" ? "ci" : "docs";
  if (p[0] === ".kdesk") return p[1] === "tests" || p[1] === "mod-tests" ? "tests" : "kdesk";
  if (p[0] === ".config" && p[1] === "nvim") return "nvim";
  if (p[0] === ".config" && p[1] === "herdr-app") {
    if (p[2] === "mods" && p[3]) return p[3].replace(/^omarchy-/, "");
    return HERDR[p[2]] ?? "herdr";
  }
  return p[0].replace(/^\./, "");
}

const listed = names => names.length > MAX ? `${names.slice(0, MAX).join(", ")} and ${names.length - MAX} more` : names.join(", ");

export function suggestMessage(files) {
  if (!files?.length) return "";
  const areas = [...new Set(files.map(f => areaOf(f.path)))];
  const kinds = new Set(files.map(f => f.kind));
  const special = areas.length === 1 ? SPECIAL[areas[0]] : areas.every(a => SPECIAL[a] && SPECIAL[a] === SPECIAL[areas[0]]) ? SPECIAL[areas[0]] : null;
  const type = special ?? (kinds.has("A") ? "feat" : "chore");
  const scope = !special && areas.length === 1 ? `(${areas[0]})` : "";
  let what;
  if (areas.length === 1) {
    const base = f => f.path.slice(f.path.lastIndexOf("/") + 1);
    const groups = [["add", "A"], ["update", "M"], ["remove", "D"]]
      .map(([verb, kind]) => [verb, files.filter(f => f.kind === kind).map(base)]).filter(([, names]) => names.length);
    let left = MAX;
    const parts = [];
    for (const [verb, names] of groups) {
      if (left <= 0) break;
      parts.push(`${verb} ${names.slice(0, left).join(", ")}`);
      left -= names.length;
    }
    what = parts.join(", ") + (left < 0 ? ` and ${-left} more` : "");
  } else {
    const verb = kinds.size === 1 && kinds.has("A") ? "add" : kinds.size === 1 && kinds.has("D") ? "remove" : "update";
    what = `${verb} ${listed(areas)}`;
  }
  return `${type}${scope}: ${what}`;
}
