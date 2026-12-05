// The per-platform decisions of the mods: node --test ~/.kdesk/mod-tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { primary, asCmd, revealLabel } from "../../.config/herdr-app/mods/omarchy-files/oskeys.js";
import { revealArgv } from "../../.config/herdr-app/mods/omarchy-files-menu/reveal.js";
import { zedPaths } from "../../.config/herdr-app/mods/omarchy-files-menu/zedpaths.js";
import { menuItems } from "../../.config/herdr-app/mods/omarchy-files/menuitems.js";
import { playerFor } from "../../.config/herdr-app/mods/omarchy-spotify/player.js";
import { PROBE, parseProbe } from "../../.config/herdr-app/mods/omarchy-docker/engine.js";
import { browserArgv } from "../../.config/herdr-app/mods/omarchy-launch-browser/browser.js";
import { parse } from "../../.config/herdr-app/mods/omarchy-sysmon/usage.js";

test("Ctrl does on Linux what Cmd does on macOS, for clicks", () => {
  assert.equal(primary({ platform: true, control: false }, "macos"), true);
  assert.equal(primary({ platform: false, control: true }, "macos"), false);
  assert.equal(primary({ platform: false, control: true }, "linux"), true);
  assert.equal(primary({ platform: true, control: false }, "linux"), false);
});

test("Ctrl does on Linux what Cmd does on macOS, for keys", () => {
  assert.equal(asCmd("ctrl-c", "linux"), "cmd-c");
  assert.equal(asCmd("ctrl-backspace", "linux"), "cmd-backspace");
  assert.equal(asCmd("shift-down", "linux"), "shift-down");
  assert.equal(asCmd("cmd-c", "macos"), "cmd-c");
  assert.equal(asCmd("ctrl-c", "macos"), "ctrl-c");
});

test("the reveal item is Finder on macOS and a folder elsewhere", () => {
  const labels = o => menuItems({ isDir: false, ...o }).filter(Boolean).map(i => i[0]);
  assert.ok(labels({}).includes("Reveal in Finder"));
  assert.ok(labels({ reveal: revealLabel("linux") }).includes("Open folder"));
  assert.ok(!labels({ remote: true }).includes("Reveal in Finder"));
  assert.equal(revealLabel("macos"), "Reveal in Finder");
});

test("reveal runs open -R on macOS and opens the parent folder on Linux", () => {
  assert.deepEqual(revealArgv("macos", "/a/b.txt"), ["open", ["-R", "/a/b.txt"]]);
  const [cmd, args] = revealArgv("linux", "/a b/c.txt");
  assert.equal(cmd, "sh");
  assert.match(args[1], /xdg-open/);
  assert.equal(args.at(-1), "/a b");
  assert.equal(revealArgv("linux", "/x").at(1).at(-1), "/");
});

test("Spotify on macOS keeps the AppleScript commands", () => {
  const mac = playerFor("macos");
  assert.deepEqual(mac.running, ["pgrep", ["-x", "Spotify"]]);
  const tell = (a, v) => mac.control(a, v)[1][1];
  assert.equal(tell("playpause"), 'tell application "Spotify" to playpause');
  assert.equal(tell("next"), 'tell application "Spotify" to next track');
  assert.equal(tell("previous"), 'tell application "Spotify" to previous track');
  assert.equal(tell("seek", 12), 'tell application "Spotify" to set player position to 12');
  assert.equal(tell("volume", 40), 'tell application "Spotify" to set sound volume to 40');
  assert.equal(tell("shuffle", true), 'tell application "Spotify" to set shuffling to not shuffling');
  assert.equal(tell("repeat", false), 'tell application "Spotify" to set repeating to not repeating');
});

test("Spotify on Linux is driven with playerctl", () => {
  const linux = playerFor("linux");
  const args = (a, v) => linux.control(a, v);
  assert.deepEqual(args("playpause"), ["playerctl", ["-p", "spotify", "play-pause"]]);
  assert.deepEqual(args("next"), ["playerctl", ["-p", "spotify", "next"]]);
  assert.deepEqual(args("seek", 12), ["playerctl", ["-p", "spotify", "position", "12"]]);
  assert.deepEqual(args("volume", 40), ["playerctl", ["-p", "spotify", "volume", "0.4"]]);
  assert.deepEqual(args("shuffle", false), ["playerctl", ["-p", "spotify", "shuffle", "Off"]]);
  assert.deepEqual(args("repeat", true), ["playerctl", ["-p", "spotify", "loop", "Playlist"]]);
});

test("the Docker probe tells which engine and its state", () => {
  assert.deepEqual(parseProbe("orbstack running\n"), { app: "OrbStack", state: "running", canStart: true });
  assert.deepEqual(parseProbe("orbstack stopped"), { app: "OrbStack", state: "stopped", canStart: true });
  assert.deepEqual(parseProbe("docker stopped"), { app: "Docker", state: "stopped", canStart: false });
  assert.deepEqual(parseProbe("docker denied"), { app: "Docker", state: "denied", canStart: false });
  assert.deepEqual(parseProbe("none missing"), { app: "Docker", state: "missing", canStart: false });
  assert.equal(parseProbe("").state, "missing");
  assert.match(PROBE, /orbctl/);
});

test("the browser is Chrome on macOS and Chrome or Chromium elsewhere", () => {
  assert.deepEqual(browserArgv("macos"), ["open", ["-na", "Google Chrome", "--args", "--new-window", "about:blank"]]);
  const [cmd, args] = browserArgv("linux");
  assert.equal(cmd, "sh");
  for (const name of ["google-chrome", "chromium", "cmd.exe"]) assert.ok(args[1].includes(name), name);
});

test("CPU and memory are added up from either unit format", () => {
  assert.deepEqual(parse("1.5\t200 MB\n2\t1 GB\n"), { cpu: 3.5, mb: 1224 });
  assert.deepEqual(parse("1\t2048 KB\n"), { cpu: 1, mb: 2 });
});

test("Open in Zed opens the project folder with the file, here or over ssh on the machine's target", () => {
  assert.deepEqual(zedPaths("/p", "/p/src/a.php", null), ["/p", "/p/src/a.php"]);
  assert.deepEqual(zedPaths("/var/www/app", "/var/www/app/x.php", "kdiaz"), ["ssh://kdiaz/var/www/app", "ssh://kdiaz/var/www/app/x.php"]);
  // A file outside the panel's folder opens alone.
  assert.deepEqual(zedPaths(null, "/etc/hosts", "kdiaz"), ["ssh://kdiaz/etc/hosts"]);
});

test("the file menu offers Open in Zed next to Open in nvim, never for a folder", () => {
  const labels = (o) => menuItems(o).filter(Boolean).map((it) => it[0]);
  assert.deepEqual(labels({ isDir: false }).slice(0, 3), ["Open in nvim", "Open in Zed", "Preview"]);
  assert.ok(!labels({ isDir: true }).includes("Open in Zed"));
});

test("Open in Zed can put the cursor on a line of the file", () => {
  assert.deepEqual(zedPaths("/p", "/p/a.php", null, 42), ["/p", "/p/a.php:42"]);
  assert.deepEqual(zedPaths("/w", "/w/x.php", "kdiaz", 7), ["ssh://kdiaz/w", "ssh://kdiaz/w/x.php:7"]);
});
