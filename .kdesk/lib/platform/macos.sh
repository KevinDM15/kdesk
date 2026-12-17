# Platform adapter: macOS.

platform_label() { echo "macOS"; }

# Files this machine keeps as they are, never saved: none on macOS.
platform_machine_files() { :; }

# A Herdr this setup does not reach (WSL: the Windows one); none on macOS.
platform_herdr_elsewhere() { :; }

# After a restore: nothing to adapt on macOS (the saved files are macOS ones).
platform_after_restore() { :; }

platform_brew_paths() { echo "/opt/homebrew/bin/brew /usr/local/bin/brew"; }

platform_herdr_supported() { [ "$(platform_arch)" = arm64 ]; }

platform_herdr_running() { pgrep -x Herdr >/dev/null 2>&1; }

platform_prereqs_check() { xcode-select -p >/dev/null 2>&1; }

platform_prereqs_plan() { echo "install the Xcode Command Line Tools (xcode-select --install)"; }

platform_prereqs_install() {
  ui_confirm "Open the Command Line Tools installer (xcode-select --install)?" || return 2
  xcode-select --install
  ui_info "Finish the installation dialog, then run the installer again."
  return 1
}

platform_font_installed() {
  ls "$HOME"/Library/Fonts/CaskaydiaMono*NerdFont* >/dev/null 2>&1 ||
    { command -v brew >/dev/null 2>&1 &&
      brew list --cask "$(manifest_packages font-cask)" >/dev/null 2>&1; }
}

platform_font_plan() { echo "brew install --cask $(manifest_packages font-cask)"; }

platform_font_install() { brew_require && brew install --cask "$(manifest_packages font-cask)"; }

platform_docker_installed() {
  command -v docker >/dev/null 2>&1 ||
    { command -v brew >/dev/null 2>&1 &&
      brew list --cask "$(manifest_packages docker-cask)" >/dev/null 2>&1; }
}

platform_docker_plan() { echo "brew install --cask $(manifest_packages docker-cask)"; }

platform_docker_install() { brew_require && brew install --cask "$(manifest_packages docker-cask)"; }

# Herdr runs on this computer: its folder is ~/.config/herdr-app, which kdesk reads and writes directly.
platform_herdr_installed() { herdr_app_present && herdr_core_present; }
platform_herdr_plan() { echo "run the remote script $(manifest_packages script "$(herdr_script)" | awk '{print $2}') (asks first)"; }
platform_herdr_install() { remote_run_script "$(herdr_script)"; }
platform_herdr_home() { echo "$HOME/.config/herdr-app"; }
platform_before_read() { :; }
platform_after_delete() { :; }
platform_herdr_cli() { echo herdr-app; }
platform_mod_path() { echo "$1"; }
