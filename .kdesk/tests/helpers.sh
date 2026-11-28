# Shared fixtures and assertions. Sourced by run.sh inside each test subshell.

fail() {
  echo "assertion failed: $*"
  exit 1
}

# A fake HOME (with a space in its path), stub commands and a tool-free PATH.
# Commands the tests decide about: present only as stubs (or removed with `without`), never the real ones a
# machine happens to have (a CI runner ships docker, gh, fzf...).
CONTROLLED=" claude docker orbctl gum brew nvim lazygit gh rg fd fzf magick convert herdr-app herdr-core playerctl "

# /bin and /usr/bin without the controlled commands, as one folder of links, made once per test run.
system_bin() {
  local dir="$KDESK_TEST_ROOT/system-bin" file name
  if [ ! -d "$dir" ]; then
    mkdir -p "$dir.tmp"
    for name in "$KDESK_SRC"/tests/stubs/*; do CONTROLLED="$CONTROLLED${name##*/} "; done
    for file in /bin/* /usr/bin/*; do
      name="${file##*/}"
      case "$CONTROLLED" in *" $name "*) continue ;; esac
      [ -e "$dir.tmp/$name" ] || ln -s "$file" "$dir.tmp/$name"
    done
    mv "$dir.tmp" "$dir"
  fi
  printf '%s' "$dir"
}

setup_sandbox() {
  SANDBOX="$(mktemp -d "$KDESK_TEST_ROOT/case.XXXXXX")" || fail "mktemp"
  export SANDBOX
  export STUB_BIN="$SANDBOX/bin"
  mkdir -p "$STUB_BIN"
  local tool
  for tool in git jq; do
    ln -s "$(command -v "$tool")" "$STUB_BIN/$tool"
  done
  local stub
  for stub in "$KDESK_SRC"/tests/stubs/*; do
    ln -s "$stub" "$STUB_BIN/$(basename "$stub")"
  done
  export PATH="$STUB_BIN:$(system_bin)"
  export KDESK_STUB_LOG="$SANDBOX/stubs.log"
  : >"$KDESK_STUB_LOG"
  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE XDG_CONFIG_HOME XDG_DATA_HOME KDESK_INTERACTIVE
  export GIT_CONFIG_NOSYSTEM=1
  export KDESK_UI=plain KDESK_PLATFORM=macos KDESK_ARCH=arm64 KDESK_BREW_PATHS=""
  new_home "$SANDBOX/fake home"
  install_tooling
}

new_home() {
  export HOME="$1"
  case "$HOME" in
    "$KDESK_TEST_ROOT"/*) ;;
    *) fail "refusing to use HOME outside the test root: $HOME" ;;
  esac
  mkdir -p "$HOME"
  printf '[user]\n\tname = Test User\n\temail = test%sexample.invalid\n' @ >"$HOME/.gitconfig"
}

install_tooling() {
  mkdir -p "$HOME/.kdesk" "$HOME/.github"
  local part
  for part in bin lib manifest tests install.sh; do
    [ -e "$KDESK_SRC/$part" ] && cp -R "$KDESK_SRC/$part" "$HOME/.kdesk/"
  done
  cp "$KDESK_SRC/../.github/README.md" "$HOME/.github/README.md"
}

put() { # put <path relative to HOME> [content]
  mkdir -p "$(dirname "$HOME/$1")"
  printf '%s\n' "${2:-content of $1}" >"$HOME/$1"
}

# Files that must be tracked, files that must never be, and files outside the manifest.
TRACKED_FIXTURES=".config/herdr-app/mods/omarchy-notes/main.js
.config/herdr-app/mods/my mod/main view.js
.config/herdr-app/mods/gitview/icons/branch.svg
.config/herdr-app/layouts/omarchy.json
.config/herdr-app/themes/nord.json
.config/herdr-app/backgrounds/omarchy/wall one.webp
.config/herdr-app/tools/reapply.py
.config/herdr-app/keys.json
.config/herdr-app/settings.json
.config/herdr-app/programs.json
.config/nvim/init.lua
.config/nvim/lazy-lock.json
.config/nvim/lua/config/options.lua"

EXCLUDED_FIXTURES=".config/herdr-app/shared.json
.config/herdr-app/view.json
.config/herdr-app/window.json
.config/herdr-app/windows.json
.config/herdr-app/seen.json
.config/herdr-app/installed.json
.config/herdr-app/data/state.json
.config/herdr-app/herdr.d.ts
.config/herdr-app/AGENTS.md
.config/herdr-app/frame/welcome/main.js
.config/herdr-app/icons/shell.svg
.config/herdr-app/update-notes.json
.config/herdr-app/update-notes-media/a.png
.config/herdr-app/herdr-app.sock
.config/herdr-app/layout.error
.config/herdr-app/keys.json.bak-pre-modal
.config/herdr-app/keys.json.reset-123
.config/herdr-app/layouts/main.json
.config/herdr-app/layouts/terminals.json
.config/herdr-app/layouts/win98.json
.config/herdr-app/layouts/win98.svg
.config/herdr-app/layouts/.state/omarchy.json
.config/herdr-app/layouts/omarchy.json.bak-pre-fx
.config/herdr-app/mods/agents/main.js
.config/herdr-app/mods/win98/main.js
.config/herdr-app/mods/workspace-status/main.js
.config/herdr-app/mods/zz-test-wr/main.js
.config/herdr-app/mods/tmp-draft/main.js
.config/herdr-app/mods/my mod/jsconfig.json
.config/herdr-app/mods/my mod/gpui-kit.d.ts
.config/herdr-app/mods/my mod/.cache/blob.bin
.config/herdr-app/mods/my mod/node_modules/x/index.js
.config/herdr-app/mods/my mod/__pycache__/a.pyc
.config/herdr-app/mods/my mod/.mod-manager-cache/a
.config/herdr-app/mods/my mod/.DS_Store
.config/herdr-app/mods/my mod/main.js.bak
.config/herdr-app/mods/my mod/.env
.config/herdr-app/mods/my mod/.env.local
.config/herdr-app/mods/my mod/server.pem
.config/herdr-app/mods/my mod/private.KEY
.config/herdr-app/mods/my mod/id_rsa
.config/herdr-app/mods/my mod/Credentials.json
.config/nvim/spell/en_custom.txt
.config/nvim/debug.log"

OUTSIDE_FIXTURES="Documents/diary.txt
.zshrc
.ssh/config
.config/other/app.toml
.config/herdr-app/odd/tasks/plan.md
.config/nvim-old/init.lua"

# Notes use fake data only.
fake_shared_json() {
  put .config/herdr-app/shared.json '{"omarchy-notes.scope":"space","omarchy-notes.items":[{"text":"buy milk"}],"launch.last":"nvim","win98.theme":"x"}'
}

fake_setup() {
  local path
  while IFS= read -r path; do put "$path"; done <<LIST
$TRACKED_FIXTURES
$EXCLUDED_FIXTURES
$OUTSIDE_FIXTURES
LIST
  fake_shared_json
}

kd() { /bin/bash "$HOME/.kdesk/bin/kdesk" "$@"; }

kgit() { git --git-dir="$HOME/.kdesk.git" --work-tree="$HOME" "$@"; }

committed_files() { kgit -c core.quotePath=false ls-tree -r --name-only HEAD; }

staged_files() { kgit -c core.quotePath=false diff --cached --name-only; }

commit_count() { kgit rev-list --count HEAD 2>/dev/null || echo 0; }

# Fake secrets are assembled at run time so this repository never contains one.
fake_github_token() { printf 'gh%s_%s' p 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr9St0Uv1Wx2'; }
fake_password() { printf 'q8Zr2m%s' Lp9xTv; }
fake_openai_key() { printf 's%s-proj-%s' k 'Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1Qq0Pp'; }

# Fingerprint of every path, type and content under a directory.
tree_hash() {
  (cd "$1" && find . -print | LC_ALL=C sort | while IFS= read -r path; do
    if [ -L "$path" ]; then
      echo "link $path $(readlink "$path")"
    elif [ -f "$path" ]; then
      echo "file $path $(shasum <"$path")"
    else
      echo "dir $path"
    fi
  done) | shasum
}

assert_eq() { [ "$1" = "$2" ] || fail "${3:-values differ}: expected [$2], got [$1]"; }
assert_contains() { case "$1" in *"$2"*) ;; *) fail "${3:-missing text} [$2] in: $1" ;; esac; }
assert_not_contains() { case "$1" in *"$2"*) fail "${3:-unexpected text} [$2] in: $1" ;; *) ;; esac; }
assert_line() { printf '%s\n' "$1" | grep -qxF -- "$2" || fail "${3:-missing line} [$2] in: $1"; }
assert_no_line() { ! printf '%s\n' "$1" | grep -qxF -- "$2" || fail "${3:-unexpected line} [$2]"; }
assert_exists() { [ -e "$1" ] || [ -L "$1" ] || fail "missing file: $1"; }
assert_missing() { [ ! -e "$1" ] && [ ! -L "$1" ] || fail "file should not exist: $1"; }

saved_machine() { # save machine A and push it to a local "remote"
  fake_setup
  ln -s "main view.js" "$HOME/.config/herdr-app/mods/my mod/link.js"
  put ".config/herdr-app/mods/my mod/run.sh" "echo run"
  chmod +x "$HOME/.config/herdr-app/mods/my mod/run.sh"
  kd init >/dev/null
  git init -q --bare "$SANDBOX/remote.git"
  git --git-dir="$SANDBOX/remote.git" symbolic-ref HEAD refs/heads/main
  kgit remote add origin "$SANDBOX/remote.git"
  kd save --yes --push >/dev/null || fail "save on machine A"
}

new_machine() { # fresh HOME with only the bare clone and the tooling
  saved_machine
  new_home "$SANDBOX/new mac"
  git clone -q --bare "$SANDBOX/remote.git" "$HOME/.kdesk.git"
  install_tooling
}

# run <command...>: captures combined output in OUT and the exit code in RC.
run() {
  OUT="$("$@" 2>&1)"
  RC=$?
}

stub_log() { cat "$KDESK_STUB_LOG"; }
