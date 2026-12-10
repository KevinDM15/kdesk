// What the Restore button says after running tools/reapply.py, read from the report it prints: one row per
// customization, "<label>  <status>". Pure, so it can be tested alone.

const DONE = /^(RESTORED|MERGED|APPLIED)/, STUCK = /^(UPSTREAM CHANGED|MISSING)/;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function rows(stdout) {
  return stdout.split("\n").map((line) => /^(.*?\S)\s{2,}(\S.*)$/.exec(line)).filter(Boolean).map((m) => ({ label: m[1], status: m[2] }));
}

// { level, title, body } for notify().
export function restoreSummary(stdout, code, stderr = "") {
  const all = rows(stdout ?? "");
  const stuck = all.filter((r) => STUCK.test(r.status)), done = all.filter((r) => DONE.test(r.status));
  const names = (list) => list.map((r) => r.label.replace(/^overlay: /, "")).join("\n");
  if (stuck.length)
    return { level: "error", title: `${plural(stuck.length, "customization")} ${stuck.length === 1 ? "needs" : "need"} a hand merge`,
      body: `${names(stuck)}${done.length ? `\n\nRestored: ${names(done)}` : ""}` };
  if (code !== 0 || !all.length)
    return { level: "error", title: "Restore failed", body: (stderr || stdout || `reapply.py exited with ${code}`).trim().split("\n").slice(-4).join("\n") };
  if (!done.length) return { level: "info", title: "Everything is already in place", body: "" };
  return { level: "success", title: `Restored ${plural(done.length, "customization")}`, body: names(done) };
}

// The bar applied a herdr-omarchy update (its record) that Restore hasn't run after yet.
export const needsRestore = (applied, restoredSha) => Boolean(applied?.sha) && applied.sha !== restoredSha;
