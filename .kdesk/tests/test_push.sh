with_remote() {
  fake_setup
  kd init >/dev/null
  git init -q --bare "$SANDBOX/remote.git"
  kgit remote add origin "$SANDBOX/remote.git"
  kd save "first" --yes >/dev/null || fail "save"
}

remote_refs() { git --git-dir="$SANDBOX/remote.git" for-each-ref; }

commit_by_hand() { # commit_by_hand <path> <content>: skips the pre-commit hook
  put "$1" "$2"
  kgit add -f -- "$HOME/$1"
  kgit commit -q --no-verify -m "by hand"
}

test_a_no_verify_commit_with_a_token_cannot_be_pushed() {
  with_remote
  commit_by_hand .config/nvim/init.lua "local t = '$(fake_github_token)'"
  run kd save --yes --push
  [ "$RC" -ne 0 ] || fail "push should be refused: $OUT"
  assert_contains "$OUT" ".config/nvim/init.lua:1"
  assert_not_contains "$OUT" "$(fake_github_token)"
  assert_eq "$(remote_refs)" ""
}

test_a_token_removed_by_a_later_commit_is_still_found() {
  with_remote
  commit_by_hand .config/nvim/init.lua "local t = '$(fake_github_token)'"
  put .config/nvim/init.lua "clean again"
  kd save --yes >/dev/null || fail "save of the cleanup"
  run kd save --yes --push
  [ "$RC" -ne 0 ] || fail "$OUT"
  assert_eq "$(remote_refs)" ""
}

test_a_manual_git_push_is_scanned_too() {
  with_remote
  kd save --yes --push >/dev/null || fail "clean push"
  local before
  before="$(remote_refs)"
  commit_by_hand .config/nvim/init.lua "local t = '$(fake_github_token)'"
  run kgit push origin HEAD
  [ "$RC" -ne 0 ] || fail "$OUT"
  assert_eq "$(remote_refs)" "$before"
}

test_an_excluded_file_committed_by_hand_cannot_be_pushed() {
  with_remote
  commit_by_hand .config/herdr-app/shared.json '{}'
  run kd save --yes --push
  [ "$RC" -ne 0 ] || fail "$OUT"
  assert_contains "$OUT" "shared.json"
  assert_eq "$(remote_refs)" ""
}

test_a_token_in_a_commit_message_cannot_be_pushed() {
  with_remote
  kgit commit -q --no-verify --allow-empty -m "note $(fake_github_token)"
  run kd save --yes --push
  [ "$RC" -ne 0 ] || fail "$OUT"
  assert_not_contains "$OUT" "$(fake_github_token)"
  assert_eq "$(remote_refs)" ""
}

test_pushing_with_nothing_to_save_shows_what_goes() {
  with_remote
  run kd save --yes --push
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "Nothing to save"
  assert_contains "$OUT" "first"
  assert_contains "$OUT" ".config/nvim/init.lua"
  assert_contains "$(remote_refs)" "refs/heads/main"
}

test_interactive_push_lists_the_commits_before_asking() {
  with_remote
  export KDESK_INTERACTIVE=1
  OUT="$(echo n | kd save 2>&1)"
  assert_contains "$OUT" ".config/nvim/init.lua"
  assert_contains "${OUT%%Push to*}" ".config/nvim/init.lua"
  assert_eq "$(remote_refs)" ""
}

test_zero_byte_shared_json_does_not_report_notes_merged() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  : >"$HOME/.config/herdr-app/shared.json"
  run kd restore
  assert_not_contains "$OUT" "Notes merged"
  assert_contains "$OUT" "notes were not merged"
  assert_exists "$HOME/.kdesk.git/kdesk-notes-pending"
  assert_eq "$(wc -c <"$HOME/.config/herdr-app/shared.json" | tr -d ' ')" 0
  put .config/herdr-app/shared.json '["not an object"]'
  run kd restore
  assert_not_contains "$OUT" "Notes merged"
  assert_exists "$HOME/.kdesk.git/kdesk-notes-pending"
  put .config/herdr-app/shared.json '{ broken'
  run kd restore
  assert_not_contains "$OUT" "Notes merged"
  assert_exists "$HOME/.kdesk.git/kdesk-notes-pending"
}
