// Opens a file in the space's nvim tab (omarchy-launch-nvim): the request goes in shared state, the launcher reads
// it. If that nvim is already running it opens the file there; otherwise it starts nvim on it in a new tab.
// `on`: the ssh machine the file lives on (null: this computer); the launcher runs nvim there.
// `line`: where to put the cursor (a content-search match).
// A new module in the folder, so a mod update does not overwrite it.
import { run, setShared } from "herdr";

export function openInNvim(file, on = null, line = null) {
  setShared("launch.request", { name: "nvim", file, on, line, at: Date.now() });
  run("mod.open", { name: "omarchy-launch-nvim" });
}
