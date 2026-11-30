# The installer starts with a checklist of what is missing, all ticked: Enter installs the ticked ones with no more
# questions (each remote script still shows its URL); numbers untick or tick; q installs nothing.

provide() { local name; for name in "$@"; do printf '#!/bin/bash\nexit 0\n' >"$STUB_BIN/$name"; chmod +x "$STUB_BIN/$name"; done; }
without() { local name; for name in "$@"; do rm -f "${STUB_BIN:?}/${name:?}"; done; }
everything_installed() {
  provide nvim lazygit gh rg fd fzf magick claude docker
  put "Library/Fonts/CaskaydiaMonoNerdFont-Regular.ttf" font
}

checklist_machine() { # nothing but Herdr and Claude Code is missing
  everything_installed
  without herdr-app hc claude
}

install_with() { # install_with <answers>: an interactive run with the checklist
  export KDESK_INTERACTIVE=1
  OUT="$(printf "$1" | kd install 2>&1)"
  RC=$?
  unset KDESK_INTERACTIVE
}

test_the_checklist_installs_what_is_missing_without_more_questions() {
  checklist_machine
  install_with '\n'
  assert_contains "$OUT" "Pick what to install"
  assert_contains "$OUT" "[x] Herdr app and core"
  assert_contains "$OUT" "[x] Claude Code"
  assert_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
  assert_contains "$(stub_log)" "https://claude.ai/install.sh"
  assert_contains "$OUT" "releases.herdr.dev/app/install.sh" "the URL is still shown"
  assert_not_contains "$OUT" "[y/N]" "no question per step"
  assert_not_contains "$OUT" "Verify your mods (not chosen)" "verify always runs"
}

test_an_unticked_item_is_not_installed() {
  checklist_machine
  install_with '1\n\n'
  assert_contains "$OUT" "[ ] "
  assert_contains "$OUT" "(not chosen)"
}

test_q_in_the_checklist_installs_nothing() {
  checklist_machine
  install_with 'q\n'
  assert_not_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
  assert_contains "$OUT" "Nothing was installed"
}
