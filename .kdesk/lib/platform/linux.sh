# Platform adapter: Linux.

platform_label() { echo "Linux"; }

# keys.json is rewritten for Linux after a restore, so saves keep the saved (macOS) version.
platform_machine_files() { echo "$KDESK_KEYS_PATH"; }

platform_after_restore() { keys_for_linux; }

# A Herdr this setup does not reach: none on Linux (WSL overrides this).
platform_herdr_elsewhere() { :; }

platform_brew_paths() { echo "/home/linuxbrew/.linuxbrew/bin/brew $HOME/.linuxbrew/bin/brew"; }

platform_herdr_supported() {
  case "$(platform_arch)" in
    x86_64 | aarch64 | arm64) return 0 ;;
    *) return 1 ;;
  esac
}

platform_herdr_running() {
  pgrep -x herdr-app >/dev/null 2>&1 || pgrep -x Herdr >/dev/null 2>&1 ||
    pgrep -x herdr >/dev/null 2>&1
}

linux_package_manager() {
  local manager
  if [ -n "${KDESK_PKG_MANAGER:-}" ]; then
    echo "$KDESK_PKG_MANAGER"
    return
  fi
  for manager in apt-get dnf pacman zypper apk; do
    if command -v "$manager" >/dev/null 2>&1; then
      [ "$manager" = apt-get ] && manager=apt
      echo "$manager"
      return
    fi
  done
  echo unknown
}

linux_apt_packages() { manifest_packages apt | tr '\n' ' '; }

platform_prereqs_check() {
  local item
  if [ "$(linux_package_manager)" = apt ]; then
    for item in $(linux_apt_packages); do
      dpkg-query -W -f='${Status}' "$item" 2>/dev/null | grep -q 'install ok installed' || return 1
    done
  else
    for item in gcc make ps curl file git lsof playerctl xdg-open; do
      command -v "$item" >/dev/null 2>&1 || return 1
    done
  fi
}

platform_prereqs_plan() {
  if [ "$(linux_package_manager)" = apt ]; then
    echo "sudo apt-get install -y $(linux_apt_packages)"
  else
    echo "ask you to install the build tools with $(linux_package_manager): a C compiler, make, procps, curl, file, git, lsof, playerctl, xdg-utils"
  fi
}

platform_prereqs_install() {
  if [ "$(linux_package_manager)" != apt ]; then
    ui_error "this system uses $(linux_package_manager), which kdesk does not drive."
    ui_info "Install these with it and run the installer again: a C compiler and make, procps (ps), curl, file, git, lsof, playerctl, xdg-utils"
    return 1
  fi
  ui_info "This needs administrator rights: sudo apt-get install -y $(linux_apt_packages)"
  ui_confirm "Run it with sudo?" || return 2
  sudo apt-get update && sudo apt-get install -y $(linux_apt_packages)
}

linux_font_dir() { echo "$HOME/.local/share/fonts/CaskaydiaMono"; }

platform_font_installed() {
  [ -n "$(find "$HOME/.local/share/fonts" -name 'CaskaydiaMono*NerdFont*' 2>/dev/null | head -n 1)" ]
}

platform_font_plan() {
  echo "download $(manifest_packages font-url) into $(linux_font_dir)"
}

platform_font_install() {
  local url
  url="$(manifest_packages font-url)"
  ui_info "Downloading $url"
  tmp_init || return 1
  curl -fsSL "$url" -o "$KDESK_TMP/font.tar.xz" || return 1
  mkdir -p "$(linux_font_dir)" || return 1
  tar -xJf "$KDESK_TMP/font.tar.xz" -C "$(linux_font_dir)" || return 1
  if command -v fc-cache >/dev/null 2>&1; then
    fc-cache -f "$(linux_font_dir)"
  fi
}

platform_docker_installed() { command -v docker >/dev/null 2>&1; }

platform_docker_plan() { echo "run $(manifest_packages script docker | awk '{print $2}') (asks first)"; }

platform_docker_install() { remote_run_script docker; }

# Herdr runs on this computer: its folder is ~/.config/herdr-app, which kdesk reads and writes directly.
platform_herdr_installed() { herdr_app_present && herdr_core_present; }
platform_herdr_plan() { echo "run the remote script $(manifest_packages script "$(herdr_script)" | awk '{print $2}') (asks first)"; }
platform_herdr_install() { remote_run_script "$(herdr_script)"; }
platform_herdr_home() { echo "$HOME/.config/herdr-app"; }
platform_before_read() { :; }
platform_after_delete() { :; }
platform_herdr_cli() { echo herdr-app; }
platform_mod_path() { echo "$1"; }
