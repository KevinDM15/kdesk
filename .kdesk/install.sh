#!/bin/bash
# Bootstrap kdesk on a new machine. This file works on its own:
#
#   curl -fsSL https://raw.githubusercontent.com/KevinDM15/kdesk/main/.kdesk/install.sh | bash
#   bash install.sh [repository-url]        (default: the kdesk repository; or KDESK_REPO_URL)
#
# It installs what is needed to run kdesk (build prerequisites, Homebrew, git,
# gum), clones the bare repository into ~/.kdesk.git and runs `kdesk install`.
# It runs before the repository exists, so it carries its own copy of the two
# values below; a test keeps them equal to manifest/packages.

set -o pipefail

APT_PACKAGES="build-essential procps curl file git lsof playerctl xdg-utils"
BREW_INSTALL_URL="https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh"
# The setup everyone installs. Only its owner pushes to it; everyone else's saves stay on their machine.
KDESK_REPO="${KDESK_REPO_DEFAULT:-https://github.com/KevinDM15/kdesk.git}"

BOOT_TMP=""

say() { printf '%s\n' "$*"; }

die() {
  printf 'error: %s\n' "$1" >&2
  exit "${2:-1}"
}

usage() { say "usage: bash install.sh [repository-url]   (default: $KDESK_REPO)"; }

confirm() {
  local answer
  if [ "${KDESK_INTERACTIVE:-0}" != 1 ] && { [ ! -t 0 ] || [ ! -t 1 ]; }; then
    say "$1 -> no (not an interactive terminal)"
    return 1
  fi
  printf '%s [y/N] ' "$1"
  read -r answer || return 1
  case "$answer" in
    y | Y | yes | YES) return 0 ;;
    *) return 1 ;;
  esac
}

make_tmp() {
  [ -n "$BOOT_TMP" ] && return 0
  BOOT_TMP="$(mktemp -d "${TMPDIR:-/tmp}/kdesk-boot.XXXXXX")" || die "cannot create a temporary directory"
  trap 'rm -rf "${BOOT_TMP:?}"' EXIT
}

is_macos() {
  case "${KDESK_PLATFORM:-}" in
    macos) return 0 ;;
    linux | wsl) return 1 ;;
    *) [ "$(uname -s)" = Darwin ] ;;
  esac
}

install_prerequisites() {
  local item missing=0
  if is_macos; then
    xcode-select -p >/dev/null 2>&1 && return 0
    confirm "Open the Command Line Tools installer (xcode-select --install)?" ||
      die "the Command Line Tools are required"
    xcode-select --install
    die "finish the Command Line Tools dialog, then run this again"
  fi
  if command -v apt-get >/dev/null 2>&1; then
    for item in $APT_PACKAGES; do
      dpkg-query -W -f='${Status}' "$item" 2>/dev/null | grep -q 'install ok installed' || missing=1
    done
    [ $missing = 0 ] && return 0
    say "This needs administrator rights: sudo apt-get install -y $APT_PACKAGES"
    confirm "Run it with sudo?" || die "the prerequisites are required"
    sudo apt-get update && sudo apt-get install -y $APT_PACKAGES || die "apt-get failed"
    return 0
  fi
  for item in gcc make ps curl file git lsof playerctl xdg-open; do
    command -v "$item" >/dev/null 2>&1 || missing=1
  done
  [ $missing = 0 ] ||
    die "install these with your package manager and run this again: a C compiler and make, procps (ps), curl, file, git, lsof, playerctl, xdg-utils"
}

load_brew() {
  local candidate
  command -v brew >/dev/null 2>&1 && return 0
  for candidate in ${KDESK_BREW_PATHS-/opt/homebrew/bin/brew /usr/local/bin/brew /home/linuxbrew/.linuxbrew/bin/brew}; do
    if [ -x "$candidate" ]; then
      eval "$("$candidate" shellenv)"
      return 0
    fi
  done
  return 1
}

install_homebrew() {
  load_brew && return 0
  say "Homebrew is missing. Remote install script: $BREW_INSTALL_URL"
  confirm "Download it and run it with bash?" || die "Homebrew is required"
  make_tmp
  curl -fsSL "$BREW_INSTALL_URL" -o "$BOOT_TMP/homebrew.sh" || die "download failed: $BREW_INSTALL_URL"
  bash "$BOOT_TMP/homebrew.sh" || die "the Homebrew installer failed"
  load_brew || die "Homebrew was installed but brew was not found"
}

install_basics() {
  local name
  for name in git gum; do
    command -v "$name" >/dev/null 2>&1 && continue
    if confirm "Install $name with Homebrew?"; then
      brew install "$name" || die "could not install $name"
    elif [ "$name" = git ]; then
      die "git is required"
    fi
    # Without gum the installer asks in plain text.
  done
}

# An existing clone gets the saves made on other machines before kdesk runs from it (an old clone's kdesk may not
# know how to fetch them): its main moves forward to origin's, only forward. Saves that exist only here are kept.
update_repository() {
  local git_dir="$1" remote here there n
  remote="$(git --git-dir="$git_dir" remote | grep -x origin || git --git-dir="$git_dir" remote | head -n 1)"
  [ -n "$remote" ] || return 0
  if ! GIT_TERMINAL_PROMPT=0 git --git-dir="$git_dir" fetch -q "$remote" "+refs/heads/main:refs/remotes/$remote/main" </dev/null 2>/dev/null; then
    say "Could not reach $remote: using the saves already on this computer."
    return 0
  fi
  there="$(git --git-dir="$git_dir" rev-parse -q --verify "refs/remotes/$remote/main")" || return 0
  here="$(git --git-dir="$git_dir" rev-parse -q --verify HEAD)"
  [ "$here" = "$there" ] && return 0
  if [ -z "$here" ] || git --git-dir="$git_dir" merge-base --is-ancestor "$here" "$there"; then
    n="$(git --git-dir="$git_dir" rev-list --count ${here:+"$here.."}"$there")"
    git --git-dir="$git_dir" update-ref refs/heads/main "$there" ${here:+"$here"} || return 0
    say "Brought $n new save$([ "$n" = 1 ] || echo s) from $remote."
  elif ! git --git-dir="$git_dir" merge-base --is-ancestor "$there" "$here"; then
    say "This computer has saves that are not on $remote, and $remote has others: kept this computer's."
  fi
}

clone_repository() {
  local url="$1" git_dir="$HOME/.kdesk.git"
  if [ -f "$git_dir/HEAD" ]; then
    say "Using the repository already in $git_dir"
    update_repository "$git_dir"
    return 0
  fi
  git clone --bare "$url" "$git_dir" && return 0
  say "For a private GitHub repository, sign in first and run this again:"
  say "  brew install gh && gh auth login && gh auth setup-git"
  die "could not clone $url"
}

# Puts kdesk on the PATH in the profile of the person's shell ($SHELL), once: a profile that already mentions
# .kdesk/bin is left as it is. An unknown shell gets the line to add by hand.
add_to_path() {
  local profile line
  case "$(basename "${SHELL:-}")" in
    zsh) profile="$HOME/.zshrc" line='export PATH="$HOME/.kdesk/bin:$PATH"' ;;
    bash) profile="$HOME/.bashrc" line='export PATH="$HOME/.kdesk/bin:$PATH"' ;;
    fish) profile="$HOME/.config/fish/config.fish" line='fish_add_path "$HOME/.kdesk/bin"' ;;
    *)
      say 'Add kdesk to your shell profile: export PATH="$HOME/.kdesk/bin:$PATH"'
      return 0
      ;;
  esac
  local shown="~${profile#"$HOME"}"
  if [ -f "$profile" ] && grep -q '\.kdesk/bin' "$profile"; then
    say "kdesk is already on your PATH ($shown)."
    return 0
  fi
  mkdir -p "$(dirname "$profile")" &&
    printf '\n# kdesk\n%s\n' "$line" >>"$profile" || {
    say "Could not write $shown. Add this line to it: $line"
    return 0
  }
  say "Added kdesk to your PATH in $shown. Open a new terminal to use it."
}

# The installer runs from a temporary copy of the tooling: HOME is only written
# by the restore step, which backs up whatever it replaces.
run_installer() {
  local status
  make_tmp
  git --git-dir="$HOME/.kdesk.git" archive HEAD .kdesk | tar -x -C "$BOOT_TMP" ||
    die "the repository does not contain .kdesk"
  /bin/bash "$BOOT_TMP/.kdesk/bin/kdesk" install
  status=$?
  if [ -f "$HOME/.kdesk/bin/kdesk" ]; then
    add_to_path
  else
    say "Your files were not restored. Run this again when you are ready."
  fi
  return $status
}

main() {
  local url="${KDESK_REPO_URL:-}"
  case "${1:-}" in
    -h | --help)
      usage
      return 0
      ;;
    -*)
      usage >&2
      die "unknown option $1" 2
      ;;
  esac
  if [ $# -gt 1 ]; then
    usage >&2
    die "too many arguments" 2
  fi
  url="${1:-${url:-$KDESK_REPO}}"
  say "Setup: $url"
  install_prerequisites
  install_homebrew
  install_basics
  clone_repository "$url"
  run_installer
}

# When piped into bash, answers must come from the terminal, not from the script.
if [ -z "${BASH_SOURCE[0]:-}" ] && [ ! -t 0 ] && (: </dev/tty) 2>/dev/null; then
  main "$@" </dev/tty
else
  main "$@"
fi
