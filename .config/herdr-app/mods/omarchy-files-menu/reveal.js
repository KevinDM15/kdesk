// How a file is shown in the system's file manager. Pure, so it can be tested alone.
// A new module in the folder, so a mod update does not overwrite it.
const folderOf = path => path.slice(0, path.lastIndexOf("/")) || "/";

// WSL has no desktop of its own: wslview hands the folder to Windows.
const OPEN_FOLDER = 'if command -v wslview >/dev/null 2>&1; then exec wslview "$1"; else exec xdg-open "$1"; fi';

// [program, arguments]: Finder selects the file itself; elsewhere its folder is opened.
export const revealArgv = (platform, abs) =>
  platform === "macos" ? ["open", ["-R", abs]] : ["sh", ["-c", OPEN_FOLDER, "sh", folderOf(abs)]];
