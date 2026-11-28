// Opens the right-click menu (the omarchy-files-menu mod) under the pointer. A new module in the folder, so a mod
// update does not overwrite it. `root` is the folder the actions are confined to; `changed` shows "View diff";
// `git` says which git actions apply ({ stage, unstage, discard }: lists of paths); `gone`: the file is deleted on disk.
import { openOverlay, shared, window } from "herdr";
import { revealLabel } from "./oskeys.js";
import { menuItems, manyItems, menuHeight } from "./menuitems.js";

export function openMenu(root, abs, isDir, changed, git, gone = false, on = null) {
  const items = menuItems({ isDir, changed, clip: shared("omarchy-files.clip"), git, gone, remote: Boolean(on), reveal: revealLabel(window()?.platform) });
  openOverlay({ mod: "omarchy-files-menu", kind: "popup", at: "pointer", width: 230, height: menuHeight(items),
    props: { mode: "menu", root, abs, isDir, changed, git, gone, on, items } });
}

// The same dialogs the menu opens, for the keyboard: rename / delete one item, or move several to the Trash.
export function openPrompt(root, abs, isDir, action, on = null) {
  openOverlay({ mod: "omarchy-files-menu", kind: "dialog", width: 420, height: action === "delete" ? 156 : 176,
    props: { mode: "prompt", action, root, abs, isDir, on } });
}
export function openTrashMany(root, paths, on = null) {
  const shown = Math.min(paths.length, 6) + (paths.length > 6 ? 1 : 0);
  openOverlay({ mod: "omarchy-files-menu", kind: "dialog", width: 420, height: 156 + shown * 18,
    props: { mode: "prompt", action: "delete", root, paths, on } });
}
// Pastes what was cut or copied into `dest`, through an invisible one-shot overlay of the menu mod.
export function runPaste(root, dest, on = null) {
  openOverlay({ mod: "omarchy-files-menu", kind: "popup", at: { x: 0, y: 0 }, width: 1, height: 1, frame: "none",
    props: { mode: "run", action: "paste", root, dest, on } });
}

// The menu for a selection of several items.
export function openMenuMany(root, paths, git, on = null) {
  const items = manyItems(paths.length, git);
  openOverlay({ mod: "omarchy-files-menu", kind: "popup", at: "pointer", width: 240, height: menuHeight(items),
    props: { mode: "menu-many", root, paths, git, on, items } });
}
