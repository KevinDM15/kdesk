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

# WSLg: Windows shows Linux windows (Herdr for Linux) by itself. Present on Windows 11 and up-to-date Windows 10.
wsl_wslg_ready() { [ -d "${KDESK_WSLG_DIR:-/mnt/wslg}" ] || [ -n "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ]; }

# Before and after installing Herdr. The Herdr on Windows cannot run this setup's mods (they use Linux commands), so
# WSL gets Herdr for Linux, which opens as a Windows window through WSLg; the Windows one stays as it is.
platform_herdr_before() {
  [ -z "$(platform_herdr_elsewhere)" ] ||
    ui_info "Your setup runs in Herdr for Linux inside WSL: the Herdr on Windows cannot run its mods. That one stays as it is."
  wsl_wslg_ready ||
    ui_warn "WSLg was not found: Herdr for Linux needs it to show its window. On Windows run: wsl --update (then restart WSL)."
}
# On WSL the setup needs Herdr for Linux, so Enter means yes to its download (it still asks, with the URL).
platform_herdr_answer() { echo yes; }
platform_herdr_after() { ui_info "Herdr for Linux is installed: open it from WSL with: herdr-app"; }

platform_docker_plan() { echo "ask you to enable Docker Desktop's WSL integration on Windows"; }

platform_docker_install() {
  ui_info "On WSL, install Docker Desktop on Windows and enable its WSL integration."
  return 2
}
