// What the right-click menu shows, decided here (in the panel's mod) and handed to the menu mod ready to draw, so the
// popup's height always matches its rows. An item is [label, id, tone?]; null is a divider. tone "danger" draws red.
// A new module in the folder, so a mod update does not overwrite it.

const ROW = 28, DIVIDER = 9, PAD = 12;
export const menuHeight = items => items.reduce((h, it) => h + (it ? ROW : DIVIDER), PAD);

const plural = n => (n === 1 ? "1 item" : `${n} items`);
const files = n => (n === 1 ? "1 file" : `${n} files`);

// Git rows for `git` = { stage: [], unstage: [], discard: [] } (see gitSets). `many`: label with counts.
function gitRows(git, { many = false, gone = false } = {}) {
  const rows = [], g = git ?? {};
  const label = (text, list) => (many ? `${text} ${files(list.length)}` : text);
  if (g.stage?.length) rows.push([label(gone ? "Stage deletion" : "Stage", g.stage), "stage"]);
  if (g.unstage?.length) rows.push([label("Unstage", g.unstage), "unstage"]);
  if (g.discard?.length) rows.push([many ? `${gone ? "Restore" : "Discard"} ${files(g.discard.length)}…` : gone ? "Restore file…" : "Discard changes…", "discard", "danger"]);
  return rows;
}

// One item. `changed`: the file has changes in git (View diff). `clip`: what was cut or copied before, if anything.
// `gone`: deleted on disk, so only git and the path copies apply. `remote`: an ssh machine (nothing to reveal there).
export function menuItems({ isDir, changed, clip, git, gone, remote, reveal = "Reveal in Finder" }) {
  const items = [];
  if (gone) {
    items.push(...gitRows(git, { gone: true }));
    if (items.length) items.push(null);
    items.push(["Copy path", "copypath"], ["Copy relative path", "copyrel"]);
    return items;
  }
  if (!isDir) items.push(["Open in nvim", "open"], ["Open in Zed", "zed"], ["Preview", "preview"]);
  if (changed) items.push(["View diff", "diff"]);
  items.push(...gitRows(git));
  if (items.length) items.push(null);
  items.push(["Cut", "cut"], ["Copy", "copy"]);
  if (clip?.paths?.length) items.push([`Paste ${clip.mode === "cut" ? "(move) " : ""}${plural(clip.paths.length)}`, "paste"]);
  items.push(null, ["Copy path", "copypath"], ["Copy relative path", "copyrel"]);
  if (!remote) items.push([reveal, "reveal"]);              // the file manager only exists on this computer
  items.push(null);
  items.push(["New file…", "newfile"], ["New folder…", "newfolder"], ["Duplicate…", "duplicate"], null);
  items.push(["Rename…", "rename"], ["Delete…", "delete", "danger"]);
  return items;
}

// A selection of `n` items.
export function manyItems(n, git) {
  const rows = gitRows(git, { many: true });
  return [...rows, ...(rows.length ? [null] : []),
    [`Cut ${plural(n)}`, "cutmany"], [`Copy ${plural(n)}`, "copymany"], null,
    [`Copy ${n} paths`, "copypaths"], null, [`Move ${plural(n)} to Trash…`, "trashmany", "danger"], null, ["Clear selection", "clear"]];
}
