test_save_refuses_a_linked_config_root() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  mv "$HOME/.config/nvim" "$SANDBOX/nvim-elsewhere"
  ln -s "$SANDBOX/nvim-elsewhere" "$HOME/.config/nvim"
  run kd save --yes
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "link to a directory"
  assert_eq "$(commit_count)" 1
}

test_files_fails_when_it_cannot_list() {
  fake_setup
  printf '#!/bin/bash\ncase "$*" in *ls-files*) exit 128 ;; esac\nexec "%s" "$@"\n' "$(readlink "$STUB_BIN/git")" >"$SANDBOX/git-broken"
  chmod +x "$SANDBOX/git-broken"
  rm "${STUB_BIN:?}/git"
  mv "$SANDBOX/git-broken" "$STUB_BIN/git"
  run kd files
  [ "$RC" -ne 0 ] || fail "a failed listing must not look complete: $OUT"
}

test_unmerged_notes_are_not_overwritten_by_the_next_save() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  put .config/herdr-app/shared.json '{"omarchy-notes.scope":"new-machine-default"}'
  export STUB_PGREP_EXIT=0
  run kd restore
  assert_contains "$OUT" "Herdr is running"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$(cat "$HOME/.local/share/kdesk/notes.json")" "buy milk"
  assert_contains "$OUT" "kdesk restore"
  export STUB_PGREP_EXIT=1
  kd restore >/dev/null || fail "restore"
  assert_eq "$(jq -r '."omarchy-notes.scope"' "$HOME/.config/herdr-app/shared.json")" space
  put .config/herdr-app/shared.json '{"omarchy-notes.scope":"later change"}'
  kd save --yes >/dev/null || fail "save after merge"
  assert_contains "$(cat "$HOME/.local/share/kdesk/notes.json")" "later change"
}

test_restore_survives_an_invalid_shared_json() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  put .config/herdr-app/shared.json '{ not json'
  run kd restore
  assert_eq "$(cat "$HOME/.config/herdr-app/shared.json")" '{ not json'
  assert_contains "$OUT" "not valid JSON"
}

test_a_failed_push_keeps_the_commit_and_says_so() {
  fake_setup
  kd init >/dev/null
  kgit remote add origin "$SANDBOX/does-not-exist.git"
  run kd save --yes --push
  [ "$RC" -ne 0 ] || fail "push should fail: $OUT"
  assert_contains "$OUT" "push failed"
  assert_eq "$(commit_count)" 1
}

test_the_remote_url_is_shown_without_credentials() {
  fake_setup
  kd init >/dev/null
  kgit remote add origin "https://user:hidden-value$(printf @)host.invalid/repo.git"
  export KDESK_INTERACTIVE=1
  OUT="$(printf 'y\nn\n' | kd save 2>&1)"
  assert_contains "$OUT" "https://host.invalid/repo.git"
  assert_not_contains "$OUT" "hidden-value"
}

test_init_on_an_empty_clone_allows_saving() {
  fake_setup
  git init -q --bare "$HOME/.kdesk.git"
  kd init >/dev/null
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
}

test_diff_before_the_first_save_shows_new_files_only_from_the_manifest() {
  fake_setup
  kd init >/dev/null
  run kd diff
  assert_eq "$RC" 0 "$OUT"
  assert_line "$OUT" "+content of .config/nvim/init.lua"
  assert_no_line "$OUT" "+content of .config/herdr-app/view.json"
  assert_no_line "$OUT" "+content of Documents/diary.txt"
  assert_eq "$(staged_files)" ""
}
