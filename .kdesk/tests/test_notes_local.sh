# Notes stay on this computer: exported to a local folder, never committed (the repository can be public).
LOCAL_NOTES=".local/share/kdesk/notes.json"

test_notes_are_kept_locally_and_never_committed() {
  fake_setup
  kd init >/dev/null
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$(cat "$HOME/$LOCAL_NOTES")" "buy milk"
  assert_eq "$(stat -c %a "$HOME/$LOCAL_NOTES" 2>/dev/null || stat -f %Lp "$HOME/$LOCAL_NOTES")" 600
  assert_no_line "$(committed_files)" "$LOCAL_NOTES"
  assert_not_contains "$(kgit grep -I 'buy milk' HEAD -- . ':!.kdesk/tests' 2>/dev/null)" "buy milk" "a note reached the repository"
  assert_not_contains "$OUT" "buy milk" "note text must never be printed"
}

test_a_secret_in_the_notes_does_not_block_the_save() {
  fake_setup
  kd init >/dev/null
  put .config/herdr-app/shared.json "{\"omarchy-notes.items\":[{\"text\":\"server password: $(fake_password)\"}]}"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_not_contains "$OUT" "$(fake_password)"
  assert_not_contains "$(kgit grep -I "$(fake_password)" HEAD 2>/dev/null)" "$(fake_password)"
}

test_the_old_notes_file_and_the_work_log_are_never_tracked() {
  fake_setup
  put .kdesk/notes/notes.json '{"omarchy-notes.scope":"old"}'
  put .kdesk/odd/tasks/kdesk.md "private log"
  kd init >/dev/null
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_no_line "$(committed_files)" ".kdesk/notes/notes.json"
  assert_no_line "$(committed_files)" ".kdesk/odd/tasks/kdesk.md"
}

test_restore_merges_the_local_notes_on_a_new_machine() {
  new_machine
  put "$LOCAL_NOTES" '{"omarchy-notes.scope":"space","omarchy-notes.items":[{"text":"buy milk"}]}'
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(jq -r '."omarchy-notes.items"[0].text' "$HOME/.config/herdr-app/shared.json")" "buy milk"
}

test_restore_without_local_notes_leaves_shared_json_alone() {
  new_machine
  put .config/herdr-app/shared.json '{"launch.last":"zsh"}'
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/herdr-app/shared.json")" '{"launch.last":"zsh"}'
}

test_a_save_removes_notes_and_log_committed_by_an_older_version() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  put .kdesk/notes/notes.json '{"omarchy-notes.scope":"old"}'
  put .kdesk/odd/tasks/kdesk.md "private log"
  kgit add -f .kdesk/notes/notes.json .kdesk/odd/tasks/kdesk.md || fail "add";  kgit -c user.name=t -c user.email=t@t commit -q --no-verify -m old >/dev/null 2>&1 || fail "old commit"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_no_line "$(committed_files)" ".kdesk/notes/notes.json"
  assert_no_line "$(committed_files)" ".kdesk/odd/tasks/kdesk.md"
  assert_exists "$HOME/.kdesk/notes/notes.json"
  assert_exists "$HOME/.kdesk/odd/tasks/kdesk.md"
}
