// Network git (fetch, pull, push) that never stops at a hidden terminal: when git or ssh asks for a
// username, password or passphrase, the question comes back to the panel, which shows a field and runs
// it again with the answer. No herdr imports, so node can test it.
//
// The answer never travels as an argument or an environment variable: it goes in a file inside a
// private folder (mktemp -d, 0700) on this computer, which the askpass helper reads once and deletes.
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
"$@"
code=$?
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

// Runs `git ...args`. `secret`/`user` answer git's questions (a secret only on this computer).
// Resolves to exec's result plus `asked`: {prompt, kind} when git stopped at a question, else null.
// `write` is herdr's writeTextFile.
export async function runGit(exec, write, args, { cwd, on = null, user = "", secret = "", timeout = 120000 } = {}) {
  if (secret && on) throw new Error("A password can only be typed for this computer; on another machine use an SSH key or a saved credential there.");
  let dir = null;
  try {
    if (secret) {
      const made = await exec("sh", ["-c", 'umask 077; mktemp -d "${TMPDIR:-/tmp}/herdr-git-secret.XXXXXX"'], {});
      dir = made.stdout.trim();
      if (made.code !== 0 || !/\/herdr-git-secret\.[A-Za-z0-9]+$/.test(dir)) { dir = null; throw new Error("Couldn't make a private folder for the password"); }
      await write(`${dir}/secret`, secret, null);
    }
    const r = await exec("sh", ["-c", SCRIPT, "sh", dir ? `${dir}/secret` : "", user ?? "", "git", ...args], { cwd, on, timeout });
    const lines = (r.stderr ?? "").split("\n");
    const at = lines.findLastIndex((l) => l.startsWith(MARK));
    const prompt = at < 0 ? null : lines[at].slice(MARK.length).trim();
    const stderr = at < 0 ? r.stderr : lines.filter((l) => !l.startsWith(MARK)).join("\n").replace(/\n+$/, "\n");
    // A refused question that git got past (ssh tried another key) is no question.
    return { ...r, stderr, asked: prompt && r.code !== 0 ? { prompt, kind: askedKind(prompt) } : null };
  } finally {
    if (dir) await exec("rm", ["-rf", dir], {});
  }
}
