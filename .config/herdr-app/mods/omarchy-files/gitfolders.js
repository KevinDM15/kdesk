// Folders in the tree show what changed inside them: each folder above a changed file gets one mark. Pure, so it can
// be tested alone. A new module in the folder, so a mod update does not overwrite it.
// `marks`: absolute path -> "A" | "M" | "D" | "U", as the tree's git scan makes it. An untracked folder comes as
// "path/" (git lists it once, not its files), so that folder is marked itself.
// A folder with one kind of change shows it; mixed changes show "M"; a conflict anywhere inside shows "U".
const merge = (a, b) => (!a || a === b ? b : a === "U" || b === "U" ? "U" : "M");

export function folderMarks(marks) {
  const out = {};
  for (const [path, mark] of Object.entries(marks)) {
    let dir = path.endsWith("/") ? path.slice(0, -1) : path.slice(0, path.lastIndexOf("/"));
    while (dir) {
      const next = merge(out[dir], mark);
      if (out[dir] === next) break;                      // the folders above already hold this too
      out[dir] = next;
      dir = dir.slice(0, dir.lastIndexOf("/"));
    }
  }
  return out;
}
