# kdesk update: what another computer saved is listed, and only those files are applied here.

update_setup() { # machine A saved and pushed, machine B restored it. Leaves HOME on B.
  UPD_A="$HOME"
  new_machine
  UPD_B="$HOME"
  kd restore >/dev/null || fail "first restore on B"
}

on_a() { export HOME="$UPD_A"; }

push_from_a() {
  kd save --yes --push >/dev/null || fail "save on A"
  export HOME="$UPD_B"
}

mod=".config/herdr-app/mods/my mod/run.sh"

test_update_check_lists_what_arrived_and_changes_nothing() {
  update_setup
  local before
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; put ".config/herdr-app/mods/my mod/extra.js" "new"; push_from_a
  before="$(kgit rev-parse HEAD)"
  run kd update --check
  assert_eq "$RC" 0 "$OUT"
  assert_line "$OUT" "modified  .config/herdr-app/keys.json"
  assert_line "$OUT" "new       .config/herdr-app/mods/my mod/extra.js"
  assert_eq "$(kgit rev-parse HEAD)" "$before"
  assert_missing "$HOME/.config/herdr-app/mods/my mod/extra.js"
}

test_update_applies_only_what_arrived_and_keeps_other_local_changes() {
  update_setup
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  put .config/herdr-app/programs.json '{"mine":"unsaved"}'
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/herdr-app/keys.json")" '{"from":"A"}'
  assert_eq "$(cat "$HOME/.config/herdr-app/programs.json")" '{"mine":"unsaved"}'
  assert_eq "$(kgit rev-parse HEAD)" "$(kgit ls-remote origin refs/heads/main | cut -f1)"
  run kd update --check
  assert_contains "$OUT" "Already up to date"
  run kd status
  assert_line "$OUT" "modified  .config/herdr-app/programs.json"
  assert_not_contains "$OUT" "keys.json"
}

test_update_marks_and_backs_up_a_file_changed_on_both() {
  update_setup
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  put .config/herdr-app/keys.json '{"from":"B"}'
  run kd update --check
  assert_line "$OUT" "modified  .config/herdr-app/keys.json (changed here)"
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/herdr-app/keys.json")" '{"from":"A"}'
  assert_eq "$(cat "$HOME"/.kdesk-backup/*/.config/herdr-app/keys.json | tail -1)" '{"from":"B"}'
}

test_update_removes_a_file_deleted_on_the_other_computer() {
  update_setup
  on_a; rm "${HOME:?}/$mod"; push_from_a
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_line "$OUT" "deleted   $mod"
  assert_missing "$HOME/$mod"
  assert_exists "$(ls -d "$HOME"/.kdesk-backup/*/ | tail -1)$mod"
}

test_update_brings_a_file_the_new_manifest_adds() {
  update_setup
  on_a
  echo ".config/extra-tool.toml" >>"$HOME/.kdesk/manifest/tracked"
  put .config/extra-tool.toml "a = 1"
  push_from_a
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/extra-tool.toml")" "a = 1"
}

test_update_without_a_yes_changes_nothing() {
  update_setup
  local before
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  before="$(cat "$HOME/.config/herdr-app/keys.json")"
  run kd update </dev/null
  assert_eq "$(cat "$HOME/.config/herdr-app/keys.json")" "$before"
}

test_update_leaves_a_computer_with_its_own_saves_alone() {
  update_setup
  put .config/herdr-app/programs.json '{"from":"B"}'
  kd save --yes >/dev/null || fail "local save on B"
  local mine
  mine="$(kgit rev-parse HEAD)"
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  run kd update --yes
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "not on origin"
  assert_eq "$(kgit rev-parse HEAD)" "$mine"
}

test_update_says_when_the_remote_cannot_be_reached() {
  update_setup
  kgit remote set-url origin "$SANDBOX/gone.git"
  run kd update --check
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "could not reach"
}

test_update_refuses_a_computer_that_never_restored() { # applying a few files would mark it restored
  new_machine; UPD_B="$HOME"; UPD_A="$SANDBOX/fake home"
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  run kd update --yes
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "kdesk restore"
  assert_missing "$HOME/.config/herdr-app/keys.json"
}

test_update_leaves_the_notes_alone() { # notes never travel: nothing to merge
  update_setup
  put .config/herdr-app/shared.json '{"omarchy-notes.items":["old"]}'; kd save --yes >/dev/null
  put .config/herdr-app/shared.json '{"omarchy-notes.items":["new"]}'
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$(cat "$HOME/.config/herdr-app/shared.json")" '"new"'
  assert_missing "$HOME/.kdesk.git/kdesk-notes-pending"
}

test_update_a_case_only_rename_keeps_the_file_and_the_backup() {
  update_setup
  local dir=.config/herdr-app/mods/x remote="$SANDBOX/remote.git" blob
  on_a; put $dir/options.js "first"; push_from_a
  kd update --yes >/dev/null || fail "first update"
  blob="$(echo renamed | git --git-dir="$remote" hash-object -w --stdin)"
  (export GIT_INDEX_FILE="$SANDBOX/ix"
    g() { git --git-dir="$remote" --work-tree="$SANDBOX" -c core.ignorecase=false "$@"; }
    g read-tree main && g update-index --force-remove $dir/options.js &&
      g update-index --add --cacheinfo "100644,$blob,$dir/Options.js" &&
      g update-ref refs/heads/main "$(g commit-tree "$(g write-tree)" -p main -m rename)") || fail "rename on the remote"
  put $dir/options.js "unsaved"
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/$dir/Options.js")" "renamed"
  grep -rq unsaved "$HOME/.kdesk-backup" || fail "unsaved work lost"
}

test_update_on_linux_marks_shortcuts_changed_here() {
  export KDESK_PLATFORM=linux KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt
  update_setup
  on_a; export KDESK_PLATFORM=macos; put .config/herdr-app/keys.json '{"keys":{"cmd-t":"tab.new"}}'; push_from_a; export KDESK_PLATFORM=linux
  kd update --yes >/dev/null || fail "first update"
  on_a; export KDESK_PLATFORM=macos; put .config/herdr-app/keys.json '{"keys":{"cmd-w":"tab.close"}}'; push_from_a; export KDESK_PLATFORM=linux
  run kd update --check
  assert_line "$OUT" "modified  .config/herdr-app/keys.json"
  put .config/herdr-app/keys.json '{"keys":{"mine":"tab.new"}}'
  run kd update --check
  assert_line "$OUT" "modified  .config/herdr-app/keys.json (changed here)"
}

test_update_that_cannot_finish_can_be_run_again() { # e.g. the copy to Herdr for Windows fails
  update_setup
  local before
  on_a; put .config/herdr-app/keys.json '{"from":"A"}'; push_from_a
  before="$(kgit rev-parse HEAD)"
  run bash -c '
    KDESK_ROOT="$HOME/.kdesk"
    for lib in ui tmp manifest platform repo backup secrets notes keys remote commands/update; do . "$KDESK_ROOT/lib/$lib.sh"; done
    manifest_load
    platform_after_restore() { return 1; }
    cmd_update --yes
  '
  assert_eq "$RC" 1 "$OUT"
  assert_eq "$(kgit rev-parse HEAD)" "$before"
  run kd update --check
  assert_line "$OUT" "modified  .config/herdr-app/keys.json"
}

test_update_keeps_a_file_the_other_computer_stopped_tracking() {
  update_setup
  assert_exists "$HOME/.config/herdr-app/themes/nord.json"
  on_a; grep -vx '.config/herdr-app/themes' "$HOME/.kdesk/manifest/tracked" >"$SANDBOX/tracked"
  command cp "$SANDBOX/tracked" "$HOME/.kdesk/manifest/tracked"; push_from_a
  run kd update --yes
  assert_eq "$RC" 0 "$OUT"
  assert_exists "$HOME/.config/herdr-app/themes/nord.json"
}
