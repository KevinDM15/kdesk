// What the top bar's kdesk block shows, from one shell call (SCRIPT). Pure, so it can be tested alone.

// Prints `kdesk status` (one line per changed file), a `--` line, then how many saves are not pushed (empty with
// no upstream). Prints `missing` when kdesk is not set up on this machine.
export const SCRIPT = `k="$HOME/.kdesk/bin/kdesk"; g="$HOME/.kdesk.git"
[ -x "$k" ] && [ -f "$g/HEAD" ] || { echo missing; exit 0; }
"$k" status 2>/dev/null
echo --
git --git-dir="$g" rev-list --count '@{u}..HEAD' 2>/dev/null`;

const CHANGE = /^(modified|new|deleted)\s/;

export function parseState(stdout) {
  const text = String(stdout ?? "");
  if (!text.includes("\n--\n") && !text.startsWith("--\n")) return { ready: false, changes: 0, ahead: 0 };
  const [status, rest] = text.split(/^--$/m);
  const changes = status.split("\n").filter(line => CHANGE.test(line)).length;
  const ahead = Number.parseInt(rest.trim(), 10) || 0;
  return { ready: true, changes, ahead };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// null: nothing to show (kdesk is not set up here).
export function view({ ready, changes, ahead }) {
  if (!ready) return null;
  if (changes) return { text: plural(changes, "change", "changes"), tone: "warn", save: true };
  if (ahead) return { text: `${ahead} not pushed`, tone: "warn", save: true };
  return { text: "saved", tone: "ok", save: false };
}

// The terminal command of the Save button: asks for a message, then runs the usual save, which shows the files
// and asks before committing and before pushing.
export const SAVE_ARGV = ["sh", "-c", `printf 'Save message (Enter for a dated one): '; read -r m
"$HOME/.kdesk/bin/kdesk" save \${m:+"$m"}
printf '\\nPress Enter to close. '; read -r _`];
