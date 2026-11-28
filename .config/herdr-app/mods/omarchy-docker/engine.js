// Which container engine is here and whether it runs: OrbStack when installed (macOS), else a plain Docker engine.
// Pure, so it can be tested alone.
// Prints "<engine> <state>".
export const PROBE = `if command -v orbctl >/dev/null 2>&1; then
  [ "$(orbctl status 2>/dev/null)" = Running ] && echo "orbstack running" || echo "orbstack stopped"
elif command -v docker >/dev/null 2>&1; then
  if error=$(docker version --format '{{.Server.Version}}' 2>&1 >/dev/null); then echo "docker running"
  else case $error in *"permission denied"*) echo "docker denied" ;; *) echo "docker stopped" ;; esac; fi
else echo "none missing"; fi`;

// OrbStack can be started from the panel; a Linux Docker service needs sudo, so it cannot.
export function parseProbe(stdout) {
  const [engine, state] = (stdout ?? "").trim().split(" ");
  const orb = engine === "orbstack";
  return { app: orb ? "OrbStack" : "Docker", state: state || "missing", canStart: orb };
}
