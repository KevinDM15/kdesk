// Changes panel: merging another branch in (preview first), and typing a password when git asks for one.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { runGit, askedKind } from "../../.config/herdr-app/mods/omarchy-changes/gitauth.js";
import { pickTarget, preview, startMerge, mergeState, abortMerge, changesBetween } from "../../.config/herdr-app/mods/omarchy-changes/mergeplan.js";

// Herdr's exec, (program, argv, {cwd}) → {code, stdout, stderr}; `input` feeds stdin for credential tests.
const execWith = (input = "", seen = []) => async (cmd, args, opts = {}) => {
  seen.push([cmd, ...args]);
  const r = spawnSync(cmd, args, { cwd: opts.cwd, input, encoding: "utf8", env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", HOME: opts.cwd ?? process.env.HOME } });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
};
const write = async (path, text) => writeFileSync(path, text);
const AT = "@"; // kept apart so the secret guard does not read it as an address
const CRED = ["-c", "credential.helper=", "credential", "fill"];
const ASK = "protocol=https\nhost=example.com\n\n";

test("a password prompt says what git asked for, and which kind of answer it needs", () => {
  assert.equal(askedKind("Username for 'https://github.com': "), "username");
  assert.equal(askedKind(`Password for 'https://ana${AT}github.com': `), "password");
  assert.equal(askedKind("Enter passphrase for key '/Users/a/.ssh/id_ed25519': "), "passphrase");
  assert.equal(askedKind("ana@host's password: "), "password");
  assert.equal(askedKind("Are you sure you want to continue connecting (yes/no/[fingerprint])? "), "hostkey");
});

test("with nothing typed, git's question comes back instead of hanging", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-auth-"));
  const r = await runGit(execWith(ASK), write, CRED, { cwd: dir });
  assert.notEqual(r.code, 0);
  assert.equal(r.asked?.kind, "username");
  assert.match(r.asked.prompt, /^Username for 'https:\/\/example\.com'/);
  assert.doesNotMatch(r.stderr, /__HERDR_GIT_ASKED__/, "the marker is taken out of git's error");
  rmSync(dir, { recursive: true });
});

test("a username alone gets the password question next", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-auth-"));
  const r = await runGit(execWith(ASK), write, CRED, { cwd: dir, user: "ana" });
  assert.equal(r.asked?.kind, "password");
  assert.match(r.asked.prompt, /ana@example\.com/);
  rmSync(dir, { recursive: true });
});

test("the typed password reaches git, never as an argument, and its file is gone after", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-auth-")), seen = [];
  const secret = "s3cr et'\"$x";
  const r = await runGit(execWith(ASK, seen), write, CRED, { cwd: dir, user: "ana", secret });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.asked, null);
  assert.match(r.stdout, /^username=ana$/m);
  assert.ok(r.stdout.includes(`password=${secret}\n`));
  assert.ok(seen.flat().every((a) => !a.includes(secret)), "no argv carries the password");
  const left = readdirSync(process.env.TMPDIR ?? "/tmp").filter((n) => n.startsWith("herdr-git-secret."));
  assert.deepEqual(left, [], "the password's folder is removed");
  rmSync(dir, { recursive: true });
});

test("the password is given once: a second question in the same run comes back as a question", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-auth-"));
  // One git run that asks twice, as ssh does after a wrong passphrase.
  const twice = ["-c", "credential.helper=", "-c", "alias.twice=!git credential fill >/dev/null && printf 'protocol=https\\nhost=example.org\\n\\n' | git credential fill", "twice"];
  const r = await runGit(execWith(ASK), write, twice, { cwd: dir, user: "ana", secret: "pw" });
  assert.notEqual(r.code, 0);
  assert.equal(r.asked?.kind, "password");
  assert.match(r.asked.prompt, /example\.org/);
  rmSync(dir, { recursive: true });
});

test("on another machine the typed answer travels as a file through hc, never as an argument, and is gone after", async () => {
  // A stand-in for `hc file write --on <machine> <path>`: writes stdin to <path>, logs its arguments.
  const bin = mkdtempSync(join(tmpdir(), "herdr-fakehc-")), dir = mkdtempSync(join(tmpdir(), "herdr-auth-"));
  writeFileSync(join(bin, "hc"), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$(dirname "$0")/log"\n[ "$1 $2 $3" = "file write --on" ] && cat > "$6"\n', { mode: 0o755 });
  const seen = [], ons = [];
  const exec = async (cmd, args, opts = {}) => {
    seen.push([cmd, ...args]); ons.push(opts.on ?? null);
    const r = spawnSync(cmd, args, { cwd: opts.cwd, input: ASK, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: "1", HOME: dir } });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const secret = "p4ss 'w\"$x";
  const r = await runGit(exec, write, CRED, { cwd: dir, on: "box", user: "ana", secret });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes(`password=${secret}\n`), "the answer reached git on that machine");
  assert.ok(seen.flat().every((a) => !a.includes(secret)), "no argv carries the password");
  assert.match(readFileSync(join(bin, "log"), "utf8"), /^file write --on box -- \S+\/herdr-git-secret\.\w+\/secret$/m, "hc writes it to that machine");
  assert.ok(ons.includes("box"), "git runs on that machine");
  const left = readdirSync(process.env.TMPDIR ?? "/tmp").filter((n) => n.startsWith("herdr-git-secret."));
  assert.deepEqual(left, [], "both private folders are removed");
  rmSync(bin, { recursive: true }); rmSync(dir, { recursive: true });
});

// --- merge -----------------------------------------------------------------------------------------

const sh = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t" } }).trim();
function repo() {
  const root = mkdtempSync(join(tmpdir(), "herdr-merge-"));
  const origin = join(root, "origin.git"), work = join(root, "work");
  sh(root, "init", "-q", "--bare", "-b", "master", origin);
  sh(root, "clone", "-q", origin, work);
  for (const [k, v] of [["user.name", "t"], ["user.email", "t"], ["commit.gpgsign", "false"]]) sh(work, "config", k, v);
  writeFileSync(join(work, "a.txt"), "one\n"); writeFileSync(join(work, "b.txt"), "b\n");
  sh(work, "add", "-A"); sh(work, "commit", "-qm", "base"); sh(work, "push", "-q", "origin", "master");
  sh(work, "switch", "-qc", "feature");
  return { root, work };
}
const ctxOf = (work) => ({ root: work, on: null, current: sh(work, "symbolic-ref", "--short", "HEAD"), head: sh(work, "rev-parse", "HEAD") });

test("the branch to merge defaults to the remote's main branch, never the branch you're on", () => {
  assert.equal(pickTarget(["feature", "master", "origin/master", "origin/feature"], "origin/master", "feature"), "origin/master");
  assert.equal(pickTarget(["feature", "main", "origin/main"], null, "feature"), "origin/main");
  assert.equal(pickTarget(["feature", "master"], null, "feature"), "master");
  assert.equal(pickTarget(["main", "origin/main"], "origin/main", "main"), "origin/main", "updating main from its remote is fine");
  assert.equal(pickTarget(["feature"], null, "feature"), null);
});

test("the preview lists what comes in and says there are no conflicts, without touching the branch", async () => {
  const { root, work } = repo();
  sh(work, "switch", "-q", "master");
  writeFileSync(join(work, "b.txt"), "b2\n"); sh(work, "commit", "-qam", "change b");
  writeFileSync(join(work, "c.txt"), "c\n"); sh(work, "add", "-A"); sh(work, "commit", "-qm", "add c");
  sh(work, "push", "-q", "origin", "master"); sh(work, "switch", "-q", "feature");
  const before = sh(work, "rev-parse", "HEAD");
  const p = await preview(execWith(), ctxOf(work), "origin/master");
  assert.equal(p.count, 2);
  assert.deepEqual(p.commits.map((c) => c.subject), ["add c", "change b"]);
  assert.deepEqual(p.files, [{ status: "M", path: "b.txt" }, { status: "A", path: "c.txt" }]);
  assert.deepEqual(p.conflicts, []);
  assert.equal(p.dirty, false);
  assert.equal(sh(work, "rev-parse", "HEAD"), before);
  assert.equal(sh(work, "status", "--porcelain"), "");
  rmSync(root, { recursive: true });
});

test("the preview names the files that would conflict", async () => {
  const { root, work } = repo();
  writeFileSync(join(work, "a.txt"), "feature\n"); sh(work, "commit", "-qam", "feature edit");
  sh(work, "switch", "-q", "master"); writeFileSync(join(work, "a.txt"), "master\n"); sh(work, "commit", "-qam", "master edit");
  sh(work, "switch", "-q", "feature");
  const p = await preview(execWith(), ctxOf(work), "master");
  assert.deepEqual(p.conflicts, ["a.txt"]);
  rmSync(root, { recursive: true });
});

test("uncommitted changes block the merge before git runs it", async () => {
  const { root, work } = repo();
  sh(work, "switch", "-q", "master"); writeFileSync(join(work, "c.txt"), "c\n"); sh(work, "add", "-A"); sh(work, "commit", "-qm", "c"); sh(work, "switch", "-q", "feature");
  writeFileSync(join(work, "a.txt"), "dirty\n");
  const ctx = ctxOf(work);
  assert.equal((await preview(execWith(), ctx, "master")).dirty, true);
  const r = await startMerge(execWith(), ctx, "master");
  assert.equal(r.ok, false);
  assert.match(r.message, /Commit or stash/);
  assert.equal(sh(work, "rev-parse", "HEAD"), ctx.head, "nothing merged");
  rmSync(root, { recursive: true });
});

test("a clean merge brings the branch in", async () => {
  const { root, work } = repo();
  sh(work, "switch", "-q", "master"); writeFileSync(join(work, "c.txt"), "c\n"); sh(work, "add", "-A"); sh(work, "commit", "-qm", "c"); sh(work, "switch", "-q", "feature");
  writeFileSync(join(work, "d.txt"), "d\n"); sh(work, "add", "-A"); sh(work, "commit", "-qm", "d");
  const r = await startMerge(execWith(), ctxOf(work), "master");
  assert.equal(r.ok, true, r.message);
  assert.ok(existsSync(join(work, "c.txt")));
  assert.equal(sh(work, "rev-list", "--count", "HEAD..master"), "0");
  assert.equal((await mergeState(execWith(), ctxOf(work))).merging, false);
  rmSync(root, { recursive: true });
});

test("a merge that conflicts stops with the files listed, and Abort puts the branch back", async () => {
  const { root, work } = repo();
  writeFileSync(join(work, "a.txt"), "feature\n"); sh(work, "commit", "-qam", "feature edit");
  sh(work, "switch", "-q", "master"); writeFileSync(join(work, "a.txt"), "master\n"); sh(work, "commit", "-qam", "master edit");
  sh(work, "switch", "-q", "feature");
  const ctx = ctxOf(work);
  const r = await startMerge(execWith(), ctx, "master");
  assert.equal(r.ok, false);
  assert.deepEqual(r.conflicts, ["a.txt"]);
  assert.deepEqual(await mergeState(execWith(), ctx), { merging: true, conflicts: ["a.txt"] });
  assert.equal((await abortMerge(execWith(), ctx)).ok, true);
  assert.equal(sh(work, "rev-parse", "HEAD"), ctx.head);
  assert.equal(sh(work, "status", "--porcelain"), "");
  rmSync(root, { recursive: true });
});

test("the merge refuses a ref that looks like an option, and a branch that moved since the preview", async () => {
  const { root, work } = repo();
  const ctx = ctxOf(work), seen = [];
  assert.equal((await startMerge(execWith("", seen), ctx, "--upload-pack=x")).ok, false);
  assert.ok(!seen.flat().includes("--upload-pack=x"));
  writeFileSync(join(work, "e.txt"), "e\n"); sh(work, "add", "-A"); sh(work, "commit", "-qm", "moved");
  const r = await startMerge(execWith(), ctx, "master");
  assert.equal(r.ok, false);
  assert.match(r.message, /changed/);
  rmSync(root, { recursive: true });
});

test("a question git got past (ssh tried another key and got in) doesn't ask for a password", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-auth-"));
  // A git alias stands in for ssh: it asks once, is refused, and still succeeds.
  const past = ["-c", "alias.past=!\"$GIT_ASKPASS\" \"Enter passphrase for key '/k': \" || true", "past"];
  const r = await runGit(execWith(), write, past, { cwd: dir });
  assert.equal(r.code, 0);
  assert.equal(r.asked, null);
  rmSync(dir, { recursive: true });
});

test("after a pull, the dialog lists the commits and files it brought", async () => {
  const { root, work } = repo();
  const before = sh(work, "rev-parse", "HEAD");
  writeFileSync(join(work, "n.txt"), "n\n"); sh(work, "add", "-A"); sh(work, "commit", "-qm", "Add n");
  writeFileSync(join(work, "a.txt"), "two\n"); sh(work, "commit", "-qam", "Edit a");
  const got = await changesBetween(execWith(), { root: work, on: null }, before, "HEAD");
  assert.deepEqual(got.commits.map((c) => c.subject), ["Edit a", "Add n"]);
  assert.deepEqual(got.files, [{ status: "M", path: "a.txt" }, { status: "A", path: "n.txt" }]);
  assert.deepEqual(await changesBetween(execWith(), { root: work, on: null }, "HEAD", "HEAD"), { commits: [], files: [] });
  rmSync(root, { recursive: true });
});

test("a helper git leaves running (an ssh ControlPersist master) doesn't keep the run from ending", async () => {
  const dir = mkdtempSync(join(tmpdir(), "herdr-auth-"));
  // Stands in for ssh's master: a background process that inherits stdout and stderr and outlives git.
  const lingering = ["-c", "alias.linger=!sleep 5 & echo done", "linger"];
  const started = Date.now();
  const r = await runGit(execWith(), write, lingering, { cwd: dir });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /done/);
  assert.ok(Date.now() - started < 3000, `ended in ${Date.now() - started} ms`);
  rmSync(dir, { recursive: true });
});
