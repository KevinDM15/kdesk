// Network git (fetch, pull, push) that never stops at a hidden terminal: when git or ssh asks for a
// username, password or passphrase, the question comes back to the panel, which shows a field and runs
// it again with the answer. No herdr imports, so node can test it.
//
// The answer never travels as an argument or an environment variable: it goes in a file inside a
// private folder (mktemp -d, 0700), which the askpass helper reads once and deletes. For another
// machine, that file is piped there with `hc file write --on <machine>` (stdin, not argv).
// Host-key questions (yes/no) are never answered.

const MARK = "__HERDR_GIT_ASKED__";

// $1: the answer's file (or ""), $2: the username (or ""), then the command.
const SCRIPT = `
d=$(mktemp -d "\${TMPDIR:-/tmp}/herdr-git-ask.XXXXXX") || exit 97
secret=$1 user=$2; shift 2
trap 'rm -rf "$d"; [ -n "$secret" ] && rm -f "$secret"' EXIT
cat > "$d/askpass" <<'EOF'
#!/bin/sh
case "$1" in
  *yes/no*|*fingerprint*) ;;
  [Uu]sername*) if [ -n "$HERDR_GIT_USER" ]; then printf '%s\\n' "$HERDR_GIT_USER"; exit 0; fi ;;
  *) if [ -n "$HERDR_GIT_SECRET" ] && [ -f "$HERDR_GIT_SECRET" ]; then cat "$HERDR_GIT_SECRET"; printf '\\n'; rm -f "$HERDR_GIT_SECRET"; exit 0; fi ;;
esac
printf '%s\\n' "$1" >> "$HERDR_GIT_ASKED"
exit 1
EOF
chmod 700 "$d/askpass"
export HERDR_GIT_SECRET="$secret" HERDR_GIT_USER="$user" HERDR_GIT_ASKED="$d/asked"
export GIT_ASKPASS="$d/askpass" SSH_ASKPASS="$d/askpass" SSH_ASKPASS_REQUIRE=force DISPLAY="\${DISPLAY:-:0}"
export GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=0
# Output goes to files, not to Herdr's pipe: an ssh ControlPersist master started here would
# otherwise keep the pipe open and the run would never end.
"$@" >"$d/out" 2>"$d/err"
code=$?
cat "$d/out"; cat "$d/err" >&2
[ -s "$d/asked" ] && printf '\\n${MARK}%s\\n' "$(tail -n 1 "$d/asked")" >&2
exit $code
`;

// What kind of answer a prompt needs: username, password, passphrase, or hostkey (never answered here).
export function askedKind(prompt) {
  if (/yes\/no|fingerprint/i.test(prompt)) return "hostkey";
  if (/^username/i.test(prompt)) return "username";
  if (/passphrase/i.test(prompt)) return "passphrase";
  return "password";
}

// Runs `git ...args` here or on machine `on`. `secret`/`user` answer git's questions.
// Resolves to exec's result plus `asked`: {prompt, kind} when git stopped at a question, else null.
// `write` is herdr's writeTextFile.
export async function runGit(exec, write, args, { cwd, on = null, user = "", secret = "", timeout = 120000 } = {}) {
  let dir = null, there = null;
  const privateDir = async (machine) => {
    const made = await exec("sh", ["-c", 'umask 077; mktemp -d "${TMPDIR:-/tmp}/herdr-git-secret.XXXXXX"'], { on: machine });
    // The last line: a login banner may come first. Absolute, so git finds it from the repo.
    const path = made.stdout.trim().split("\n").pop().trim();
    if (made.code !== 0 || !/^\/[^\n]*\/herdr-git-secret\.[A-Za-z0-9]+$/.test(path)) throw new Error("Couldn't make a private folder for the password");
    return path;
  };
  try {
    if (secret) {
      dir = await privateDir(null);
      await write(`${dir}/secret`, secret, null);
      if (on) {
        there = await privateDir(on);
        const sent = await exec("sh", ["-c", 'hc file write --on "$1" -- "$2" < "$3"', "sh", on, `${there}/secret`, `${dir}/secret`], {});
        if (sent.code !== 0) throw new Error(`Couldn't send the password to ${on}: ${(sent.stderr || sent.stdout).trim()}`);
        // Sent: the copy here goes now, not after git (which may take long on that machine).
        await exec("rm", ["-rf", "--", dir], {}).catch(() => null);
        dir = null;
      }
    }
    const secretPath = there ?? dir;
    const r = await exec("sh", ["-c", SCRIPT, "sh", secretPath ? `${secretPath}/secret` : "", user ?? "", "git", ...args], { cwd, on, timeout });
    const lines = (r.stderr ?? "").split("\n");
    const at = lines.findLastIndex((l) => l.startsWith(MARK));
    const prompt = at < 0 ? null : lines[at].slice(MARK.length).trim();
    const stderr = at < 0 ? r.stderr : lines.filter((l) => !l.startsWith(MARK)).join("\n").replace(/\n+$/, "\n");
    // A refused question that git got past (ssh tried another key) is no question.
    return { ...r, stderr, asked: prompt && r.code !== 0 ? { prompt, kind: askedKind(prompt) } : null };
  } finally {
    if (there) await exec("rm", ["-rf", "--", there], { on }).catch(() => null);
    if (dir) await exec("rm", ["-rf", "--", dir], {}).catch(() => null);
  }
}
