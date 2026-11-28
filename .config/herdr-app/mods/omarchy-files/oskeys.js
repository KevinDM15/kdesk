// The modifier the person presses on each system: Cmd on macOS, Ctrl on Linux. Pure, so it can be tested alone.
// A new module in the folder, so a mod update does not overwrite it.
export const isMac = platform => platform === "macos";

// Was the click made with the main modifier held?
export const primary = (mods, platform) => Boolean(isMac(platform) ? mods.platform : mods.control);

// The panel's shortcuts are written as "cmd-x"; elsewhere "ctrl-x" means the same.
export const asCmd = (keystroke, platform) => (isMac(platform) ? keystroke : keystroke.replace(/^ctrl-/, "cmd-"));

export const revealLabel = platform => (isMac(platform) ? "Reveal in Finder" : "Open folder");
