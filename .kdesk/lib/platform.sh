# Detects the platform and loads its adapter (lib/platform/<name>.sh).
# Every adapter defines the same platform_* functions.

platform_detect() {
  if [ -n "${KDESK_PLATFORM:-}" ]; then
    echo "$KDESK_PLATFORM"
  elif [ "$(uname -s)" = Darwin ]; then
    echo macos
  elif [ -n "${WSL_DISTRO_NAME:-}" ] || grep -qi microsoft /proc/version 2>/dev/null; then
    echo wsl
  else
    echo linux
  fi
}

platform_arch() {
  echo "${KDESK_ARCH:-$(uname -m)}"
}

# Makes brew and user-level installs visible on PATH.
platform_load_path() {
  local brew candidate
  case ":$PATH:" in
    *":$HOME/.local/bin:"*) ;;
    *) PATH="$PATH:$HOME/.local/bin" ;;
  esac
  export PATH
  command -v brew >/dev/null 2>&1 && return 0
  for candidate in ${KDESK_BREW_PATHS-$(platform_brew_paths)}; do
    if [ -x "$candidate" ]; then
      brew="$candidate"
      eval "$("$brew" shellenv)"
      return 0
    fi
  done
  return 0
}

brew_require() {
  command -v brew >/dev/null 2>&1 && return 0
  ui_error "Homebrew is required for this step"
  return 1
}

case "$(platform_detect)" in
  macos) . "$KDESK_ROOT/lib/platform/macos.sh" ;;
  linux) . "$KDESK_ROOT/lib/platform/linux.sh" ;;
  wsl) . "$KDESK_ROOT/lib/platform/wsl.sh" ;;
  *)
    ui_error "unsupported platform: $(platform_detect)"
    exit 1
    ;;
esac
