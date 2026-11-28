// How a new browser window is opened on each system. Pure, so it can be tested alone.
// Linux: the first Chrome or Chromium found; WSL without one: Chrome on Windows.
const OPEN_LINUX = `for browser in google-chrome google-chrome-stable chromium chromium-browser; do
  if command -v "$browser" >/dev/null 2>&1; then nohup "$browser" --new-window about:blank >/dev/null 2>&1 & exit 0; fi
done
if command -v cmd.exe >/dev/null 2>&1; then exec cmd.exe /c start chrome --new-window about:blank; fi
echo "Is Google Chrome or Chromium installed?" >&2; exit 1`;

export const browserArgv = platform => (platform === "macos"
  ? ["open", ["-na", "Google Chrome", "--args", "--new-window", "about:blank"]]
  : ["sh", ["-c", OPEN_LINUX]]);
