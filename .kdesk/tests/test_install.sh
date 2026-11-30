step_titles() {
  local file
  for file in "$HOME"/.kdesk/lib/steps/[0-9]*.sh; do
    /bin/bash -c '. "$1"; step_title' _ "$file"
  done
}

without() { # remove stub commands from the sandbox PATH
  local name
  for name in "$@"; do
    rm -f "${STUB_BIN:?}/${name:?}"
  done
}

provide() { # pretend these commands are already installed
  local name
  for name in "$@"; do
    printf '#!/bin/bash\nexit 0\n' >"$STUB_BIN/$name"
    chmod +x "$STUB_BIN/$name"
  done
}

everything_installed() {
  provide nvim lazygit gh rg fd fzf magick claude docker
  put "Library/Fonts/CaskaydiaMonoNerdFont-Regular.ttf" font
}

# install_answering <answers>: interactive run reading the answers line by line.
install_answering() {
  export KDESK_INTERACTIVE=1 KDESK_CHECKLIST=0   # these tests answer each step's question
  OUT="$(printf "$1" | kd install 2>&1)"
  RC=$?
  unset KDESK_INTERACTIVE
}

test_dry_run_changes_nothing_and_lists_every_step() {
  fake_setup
  without herdr-app hc
  local before title count=0
  before="$(tree_hash "$HOME")"
  run kd install --dry-run
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(tree_hash "$HOME")" "$before" "dry run must not change HOME"
  while IFS= read -r title; do
    assert_contains "$OUT" "$title"
    count=$((count + 1))
  done < <(step_titles)
  assert_eq "$count" 8
  assert_contains "$OUT" "https://releases.herdr.dev/app/install.sh"
  assert_contains "$OUT" "neovim"
  assert_not_contains "$(stub_log)" "brew install"
  assert_not_contains "$(stub_log)" "curl "
  assert_not_contains "$(stub_log)" "sudo "
  assert_not_contains "$(stub_log)" "herdr-app check"
}

test_dry_run_changes_nothing_on_a_cloned_machine() {
  new_machine
  local before
  before="$(tree_hash "$HOME")"
  run kd install --dry-run
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(tree_hash "$HOME")" "$before"
}

test_install_rejects_unknown_options() {
  run kd install --dryrun
  assert_eq "$RC" 2 "$OUT"
  assert_not_contains "$(stub_log)" "brew install"
}

test_missing_tools_are_installed_one_by_one() {
  provide claude docker
  install_answering 'y\ny\n'
  assert_contains "$(stub_log)" "brew install neovim"
  assert_contains "$(stub_log)" "brew install ripgrep"
  assert_contains "$(stub_log)" "brew install imagemagick"
  assert_not_contains "$(stub_log)" "brew install git"
  assert_contains "$(stub_log)" "brew install --cask font-caskaydia-mono-nerd-font"
  assert_contains "$OUT" "Summary"
}

test_a_second_run_skips_what_is_done() {
  everything_installed
  run kd install
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "already done"
  assert_not_contains "$(stub_log)" "brew install"
  assert_not_contains "$(stub_log)" "curl "
}

test_a_remote_script_needs_a_yes() {
  everything_installed
  without herdr-app hc
  install_answering 'n\n'
  assert_contains "$OUT" "https://releases.herdr.dev/app/install.sh"
  assert_not_contains "$(stub_log)" "curl "
  assert_contains "$OUT" "Skipped"
  run kd install
  assert_not_contains "$(stub_log)" "curl " "no terminal means no"
  : >"$KDESK_STUB_LOG"
  install_answering 'y\n'
  assert_contains "$(stub_log)" "curl -fsSL https://releases.herdr.dev/app/install.sh"
  assert_contains "$(stub_log)" "remote-script-ran"
}

test_only_the_core_is_installed_when_the_app_exists() {
  everything_installed
  without hc
  install_answering 'y\n'
  assert_contains "$(stub_log)" "https://releases.herdr.dev/core/install.sh"
  assert_not_contains "$(stub_log)" "releases.herdr.dev/app/"
}

test_an_unsupported_processor_fails_the_herdr_step() {
  everything_installed
  without herdr-app hc
  export KDESK_ARCH=x86_64
  run kd install
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "not supported"
  assert_not_contains "$(stub_log)" "curl "
}

test_a_failed_step_can_stop_the_installer() {
  export STUB_BREW_FAIL=neovim
  install_answering 'y\nn\n'
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "Continue with the next step?"
  assert_contains "$OUT" "Failed"
  assert_contains "$OUT" "Not run"
  assert_not_contains "$(stub_log)" "font-caskaydia"
}

test_a_failed_step_can_be_passed() {
  export STUB_BREW_FAIL=neovim
  install_answering 'y\ny\ny\nn\nn\n'
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$(stub_log)" "brew install ripgrep" "other tools still install"
  assert_contains "$(stub_log)" "brew install --cask font-caskaydia-mono-nerd-font"
  assert_contains "$OUT" "neovim"
}

test_missing_homebrew_is_offered_with_its_url() {
  without brew
  install_answering 'n\ny\nn\nn\n'
  assert_contains "$OUT" "https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh"
  assert_not_contains "$(stub_log)" "curl "
  assert_contains "$OUT" "Homebrew is required"
}

test_only_the_ticked_extras_are_installed() {
  everything_installed
  without claude docker
  install_answering 'y\nn\ny\n'
  assert_contains "$(stub_log)" "curl -fsSL https://claude.ai/install.sh"
  assert_not_contains "$(stub_log)" "brew install --cask orbstack"
  : >"$KDESK_STUB_LOG"
  install_answering 'n\ny\n'
  assert_contains "$(stub_log)" "brew install --cask orbstack"
  assert_not_contains "$(stub_log)" "curl "
}

test_verify_checks_only_your_mods_and_reports_failures() {
  everything_installed
  fake_setup
  run kd install
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$(stub_log)" "herdr-app check $HOME/.config/herdr-app/mods/omarchy-notes"
  assert_contains "$(stub_log)" "herdr-app check $HOME/.config/herdr-app/mods/my mod"
  assert_not_contains "$(stub_log)" "mods/agents"
  assert_not_contains "$(stub_log)" "mods/zz-test-wr"
  put .config/herdr-app/mods/broken-mod/main.js
  run kd install
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "broken-mod"
  assert_contains "$OUT" "TypeError: broken mod"
}

test_the_restore_step_restores_a_cloned_machine() {
  new_machine
  everything_installed
  install_answering 'y\n'
  assert_eq "$RC" 0 "$OUT"
  assert_exists "$HOME/.config/nvim/init.lua"
  run kd install
  assert_contains "$OUT" "already restored"
}

test_the_restore_step_can_be_declined() {
  new_machine
  everything_installed
  install_answering 'n\n'
  assert_missing "$HOME/.config/nvim/init.lua"
  assert_contains "$OUT" "Skipped"
}

test_linux_plan_uses_apt_and_the_font_archive() {
  export KDESK_PLATFORM=linux KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt STUB_DPKG_EXIT=1
  run kd install --dry-run
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "sudo apt-get install -y build-essential procps curl file git"
  assert_contains "$OUT" "CascadiaMono.tar.xz"
  assert_not_contains "$(stub_log)" "sudo "
}

test_linux_prerequisites_ask_before_sudo() {
  everything_installed
  export KDESK_PLATFORM=linux KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt STUB_DPKG_EXIT=1
  put ".local/share/fonts/x/CaskaydiaMonoNerdFont-Regular.ttf" font
  install_answering 'n\n'
  assert_not_contains "$(stub_log)" "sudo "
  install_answering 'y\n'
  assert_contains "$(stub_log)" "sudo apt-get install -y build-essential"
}

test_other_package_managers_are_named_not_guessed() {
  export KDESK_PLATFORM=linux KDESK_PKG_MANAGER=dnf
  run /bin/bash -c '
    KDESK_ROOT="$HOME/.kdesk"
    for lib in ui tmp manifest platform; do . "$KDESK_ROOT/lib/$lib.sh"; done
    manifest_load && platform_prereqs_install'
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "dnf"
  assert_contains "$OUT" "procps"
  assert_not_contains "$(stub_log)" "sudo "
}

test_wsl_is_marked_experimental() {
  export KDESK_PLATFORM=wsl KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt
  run kd install --dry-run
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "experimental"
  assert_contains "$OUT" "Docker Desktop"
}

test_every_platform_defines_the_same_functions() {
  local name list expected=""
  for name in macos linux wsl; do
    list="$(KDESK_ROOT="$KDESK_SRC" /bin/bash -c '. "$KDESK_ROOT/lib/platform/$1.sh"; declare -F' _ "$name" |
      awk '$3 ~ /^platform_/ {print $3}')"
    [ -n "$expected" ] || expected="$list"
    assert_eq "$list" "$expected" "$name adapter"
  done
}

bootstrap() { /bin/bash "$KDESK_SRC/install.sh" "$@"; }

test_bootstrap_clones_and_installs_a_new_machine() {
  saved_machine
  new_home "$SANDBOX/fresh mac"
  everything_installed
  export KDESK_INTERACTIVE=1
  OUT="$(echo y | bootstrap "$SANDBOX/remote.git" 2>&1)" || fail "bootstrap: $OUT"
  assert_exists "$HOME/.kdesk.git/HEAD"
  assert_exists "$HOME/.kdesk/bin/kdesk"
  assert_exists "$HOME/.config/nvim/init.lua"
  assert_exists "$HOME/.kdesk.git/hooks/pre-commit"
  kd save --yes >/dev/null || fail "the restored machine can save"
}

test_bootstrap_installs_from_the_kdesk_repository_by_default() {
  assert_contains "$(cat "$KDESK_SRC/install.sh")" 'KDESK_REPO_DEFAULT:-https://github.com/KevinDM15/kdesk.git'
  saved_machine
  new_home "$SANDBOX/fresh mac"
  everything_installed
  export KDESK_REPO_DEFAULT="$SANDBOX/remote.git"   # stands in for github.com/KevinDM15/kdesk.git
  run bootstrap
  assert_exists "$HOME/.kdesk.git/HEAD"
  assert_contains "$OUT" "$SANDBOX/remote.git"
  run bootstrap --nope
  assert_eq "$RC" 2 "$OUT"
}

test_bootstrap_reads_the_url_from_the_environment() {
  export KDESK_REPO_URL="$SANDBOX/missing.git"
  run bootstrap
  [ "$RC" -ne 0 ] || fail "clone of a missing repository must fail: $OUT"
  assert_contains "$OUT" "$SANDBOX/missing.git"
  assert_contains "$OUT" "gh auth login"
}

test_bootstrap_does_not_run_homebrew_without_a_yes() {
  without brew
  run bootstrap "$SANDBOX/remote.git"
  [ "$RC" -ne 0 ] || fail "$OUT"
  assert_contains "$OUT" "https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh"
  assert_not_contains "$(stub_log)" "curl "
}

test_bootstrap_matches_the_manifest() {
  local script url package
  script="$(cat "$KDESK_SRC/install.sh")"
  url="$(awk '$1 == "script" && $2 == "homebrew" {print $4}' "$KDESK_SRC/manifest/packages")"
  assert_contains "$script" "$url"
  package="$(awk '$1 == "apt" {printf "%s%s", sep, $2; sep=" "}' "$KDESK_SRC/manifest/packages")"
  assert_contains "$script" "APT_PACKAGES=\"$package\""
}

test_nothing_is_installed_without_a_yes() {
  provide claude docker
  run kd install
  assert_not_contains "$(stub_log)" "brew install" "no terminal means no"
  assert_contains "$OUT" "Skipped"
  install_answering 'n\nn\n'
  assert_not_contains "$(stub_log)" "brew install"
}

test_command_line_tools_dialog_needs_a_yes() {
  everything_installed
  export STUB_XCODE_EXIT=1
  run kd install
  assert_not_contains "$(stub_log)" "xcode-select --install"
  install_answering 'y\nn\n'
  assert_contains "$(stub_log)" "xcode-select --install"
}

test_bootstrap_installs_nothing_without_a_yes() {
  without gum
  export STUB_XCODE_EXIT=1
  run bootstrap "$SANDBOX/remote.git"
  [ "$RC" -ne 0 ] || fail "$OUT"
  assert_not_contains "$(stub_log)" "xcode-select --install"
  export STUB_XCODE_EXIT=0
  run bootstrap "$SANDBOX/remote.git"
  assert_not_contains "$(stub_log)" "brew install"
}

test_declining_restore_still_installs_the_hook() {
  new_machine
  everything_installed
  assert_missing "$HOME/.kdesk.git/hooks/pre-commit"
  install_answering 'n\n'
  assert_exists "$HOME/.kdesk.git/hooks/pre-commit"
  assert_exists "$HOME/.kdesk.git/hooks/pre-push"
  assert_eq "$(kgit config status.showUntrackedFiles)" no
  assert_missing "$HOME/.config/nvim/init.lua"
}

test_bootstrap_piped_into_bash_takes_the_url_and_asks_before_installing() {
  saved_machine
  new_home "$SANDBOX/piped mac"
  everything_installed
  # What `curl -fsSL .../install.sh | bash -s <url>` does: the script arrives on stdin.
  run /bin/bash -c 'cat "$1" | /bin/bash -s "$2"' _ "$KDESK_SRC/install.sh" "$SANDBOX/remote.git"
  assert_exists "$HOME/.kdesk.git/HEAD"
  assert_contains "$OUT" "Your files were not restored"
  assert_missing "$HOME/.config/nvim/init.lua"
  assert_not_contains "$(stub_log)" "curl " "no terminal means no"
  assert_not_contains "$OUT" "syntax error"
}

# After restoring, kdesk is put on the PATH in the profile of the person's shell, once.
bootstrap_with_shell() { # bootstrap_with_shell <shell path>
  saved_machine
  new_home "$SANDBOX/fresh mac"
  everything_installed
  export KDESK_INTERACTIVE=1 SHELL="$1"
  OUT="$(echo y | bootstrap "$SANDBOX/remote.git" 2>&1)" || fail "bootstrap: $OUT"
}

test_bootstrap_adds_kdesk_to_the_zsh_path_once() {
  bootstrap_with_shell /bin/zsh
  assert_contains "$(cat "$HOME/.zshrc")" 'export PATH="$HOME/.kdesk/bin:$PATH"'
  assert_contains "$OUT" "~/.zshrc"
  OUT="$(echo y | bootstrap "$SANDBOX/remote.git" 2>&1)" || fail "second bootstrap: $OUT"
  assert_eq "$(grep -c '.kdesk/bin' "$HOME/.zshrc")" 1 "added once"
}

test_bootstrap_adds_kdesk_to_the_bash_path() {
  bootstrap_with_shell /bin/bash
  assert_contains "$(cat "$HOME/.bashrc")" 'export PATH="$HOME/.kdesk/bin:$PATH"'
}

test_bootstrap_adds_kdesk_to_the_fish_path() {
  bootstrap_with_shell /usr/bin/fish
  assert_contains "$(cat "$HOME/.config/fish/config.fish")" 'fish_add_path "$HOME/.kdesk/bin"'
}

test_bootstrap_leaves_a_profile_that_already_has_it() {
  saved_machine
  new_home "$SANDBOX/fresh mac"
  everything_installed
  printf '%s\n' '# mine' 'export PATH="$HOME/.kdesk/bin:$PATH"' >"$HOME/.zshrc"
  export KDESK_INTERACTIVE=1 SHELL=/bin/zsh
  OUT="$(echo y | bootstrap "$SANDBOX/remote.git" 2>&1)" || fail "bootstrap: $OUT"
  assert_eq "$(cat "$HOME/.zshrc")" "$(printf '%s\n' '# mine' 'export PATH="$HOME/.kdesk/bin:$PATH"')" "untouched"
}
