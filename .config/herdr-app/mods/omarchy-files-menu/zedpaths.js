// Which paths `zed` gets. Pure, so it can be tested alone.
// A new module in the folder, so a mod update does not overwrite it.

// The paths for `zed`: the folder, then the file; `target` is the machine's ssh destination (null: this computer).
// `line`: where the cursor goes (file:line).
export function zedPaths(root, abs, target, line = null) {
  const at = (path) => (target ? `ssh://${target}${path}` : path), file = at(abs) + (line ? `:${line}` : "");
  return root && abs.startsWith(root + "/") ? [at(root), file] : [file];
}
