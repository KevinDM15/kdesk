# Platform adapter: Linux inside WSL. Herdr does not document WSL, so it is
# experimental; everything not listed here behaves like Linux.

. "$KDESK_ROOT/lib/platform/linux.sh"

platform_label() { echo "Linux inside WSL (experimental)"; }

# Herdr installed on Windows: where its official installer puts it (%LOCALAPPDATA%\Programs\herdr-app), seen from
# WSL under /mnt, or herdr-app.exe on the PATH WSL takes from Windows. This setup never reaches that Herdr.
platform_herdr_elsewhere() {
  local exe
  for exe in "${KDESK_WINDOWS_ROOT:-/mnt}"/*/Users/*/AppData/Local/Programs/herdr-app/herdr-app.exe; do
    if [ -f "$exe" ]; then
      echo "$exe"
      return 0
    fi
  done
  [ -z "${KDESK_WINDOWS_ROOT:-}" ] || return 0     # tests point at a fake Windows: the PATH is not looked at
  command -v herdr-app.exe 2>/dev/null || true
}

platform_docker_plan() { echo "ask you to enable Docker Desktop's WSL integration on Windows"; }

platform_docker_install() {
  ui_info "On WSL, install Docker Desktop on Windows and enable its WSL integration."
  return 2
}
