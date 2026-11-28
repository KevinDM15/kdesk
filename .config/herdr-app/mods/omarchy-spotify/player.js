// How Spotify is asked and told on each system: AppleScript on macOS, playerctl (MPRIS) on Linux. Both answer the
// same tab-separated line, so the mod reads one format. Pure, so it can be tested alone.
// line: name, artist, playing|paused, position s, duration ms, cover URL, track id, shuffle, repeat, volume 0-100
const MAC_READ = `tell application "Spotify"
  if player state is stopped then return "stopped"
  set t to current track
  return (name of t) & tab & (artist of t) & tab & (player state as text) & tab & (player position as text) & tab & ((duration of t) as text) & tab & (artwork url of t) & tab & (id of t) & tab & (shuffling as text) & tab & (repeating as text) & tab & (sound volume as text)
end tell`;

const MAC_TELL = {
  playpause: () => "playpause",
  next: () => "next track",
  previous: () => "previous track",
  seek: seconds => `set player position to ${seconds}`,
  volume: percent => `set sound volume to ${percent}`,
  shuffle: () => "set shuffling to not shuffling",       // AppleScript toggles from what Spotify has
  repeat: () => "set repeating to not repeating",
};

export const LINUX_READ = `p() { playerctl -p spotify "$@" 2>/dev/null; }
m() { p metadata "$1"; }
status=$(p status)
case $status in Playing) state=playing ;; Paused) state=paused ;; *) echo stopped; exit 0 ;; esac
length=$(m mpris:length); shuffle=false; repeat=false
[ "$(p shuffle)" = On ] && shuffle=true
case "$(p loop)" in Track|Playlist) repeat=true ;; esac
volume=$(p volume | awk '{ printf "%d", $1 * 100 + 0.5 }')
printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$(m xesam:title)" "$(m xesam:artist)" "$state" "$(p position)" \\
  "$(( \${length:-0} / 1000 ))" "$(m mpris:artUrl)" "$(m mpris:trackid)" "$shuffle" "$repeat" "\${volume:-0}"`;

const LINUX_TELL = {
  playpause: () => ["play-pause"],
  next: () => ["next"],
  previous: () => ["previous"],
  seek: seconds => ["position", String(seconds)],
  volume: percent => ["volume", String(percent / 100)],
  shuffle: on => ["shuffle", on ? "On" : "Off"],
  repeat: on => ["loop", on ? "Playlist" : "None"],
};

// A 16x16 BMP of the cover, then its bytes as hex text. $1: the cover, $2: where to write the BMP.
const MAC_THUMB = 'sips -z 16 16 -s format bmp "$1" --out "$2" >/dev/null 2>&1 && xxd -p -c 100000 "$2"';
export const LINUX_THUMB = `im=$(command -v magick || command -v convert) || exit 1
"$im" "$1" -resize '16x16!' -alpha off "BMP3:$2" && od -An -v -tx1 "$2" | tr -d ' \\n'`;

const mac = {
  running: ["pgrep", ["-x", "Spotify"]],
  read: ["osascript", ["-e", MAC_READ]],
  control: (action, value) => ["osascript", ["-e", `tell application "Spotify" to ${MAC_TELL[action](value)}`]],
  thumb: MAC_THUMB,
};

const linux = {
  running: ["playerctl", ["-p", "spotify", "status"]],
  read: ["sh", ["-c", LINUX_READ]],
  control: (action, value) => ["playerctl", ["-p", "spotify", ...LINUX_TELL[action](value)]],
  thumb: LINUX_THUMB,
};

export const playerFor = platform => (platform === "macos" ? mac : linux);
