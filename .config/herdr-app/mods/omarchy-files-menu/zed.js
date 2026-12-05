// Opens a file in Zed, beside nvim. On an ssh machine Zed runs here and its remote server works there, so typing
// doesn't wait on the ping. The project folder opens with the file, so Zed's language server sees the whole project.
// A new module in the folder, so a mod update does not overwrite it.
import { exec, hc, notify } from "herdr";
import { zedPaths } from "./zedpaths.js";

// A Herdr machine's name is not always its ssh destination: `hc machine ls` knows the target.
async function targetOf(on) {
  if (!on) return null;
  const r = await hc(["machine", "ls", "--json"]);
  const m = r.code === 0 ? JSON.parse(r.stdout).machines?.find((x) => x.name === on) : null;
  if (!m?.target) throw new Error(`Machine ${on} not found.`);
  return m.target;
}

// Homebrew's bin isn't on the PATH an app starts with.
const ZED = 'PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"; command -v zed >/dev/null || { echo "Zed is not installed." >&2; exit 127; }; exec zed "$@"';

export async function openInZed(root, abs, on, line = null) {
  try {
    const paths = zedPaths(root, abs, await targetOf(on), line);
    const r = await exec("sh", ["-c", ZED, "sh", ...paths], { timeout: 15000 });
    if (r.code !== 0) throw new Error((r.stderr || "Zed didn't open.").trim());
  } catch (e) {
    notify({ title: "Open in Zed", body: String(e?.message ?? e), level: "error", timeout: 5000 });
  }
}
