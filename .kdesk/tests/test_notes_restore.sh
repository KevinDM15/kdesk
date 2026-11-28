backup_count() { ls "$HOME/.kdesk-backup" 2>/dev/null | wc -l | tr -d ' '; }

test_notes_export_only_notes_keys_sorted() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  local notes
  notes="$(cat "$HOME/.local/share/kdesk/notes.json")"
  assert_eq "$(printf '%s' "$notes" | jq -c 'keys_unsorted')" '["omarchy-notes.items","omarchy-notes.scope"]'
  assert_not_contains "$notes" "launch.last"
}

test_notes_export_keeps_the_old_file_when_shared_has_no_notes() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  put .config/herdr-app/shared.json '{"launch.last":"x"}'
  kd save --yes >/dev/null || fail "second save"
  assert_contains "$(cat "$HOME/.local/share/kdesk/notes.json")" "buy milk"
}

test_restore_backs_up_before_overwriting() {
  new_machine
  put .config/herdr-app/keys.json "machine keys"
  put ".config/nvim/init.lua" "machine nvim"
  put .config/herdr-app/mods/mine-only/main.js "keep me"
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/herdr-app/keys.json")" "content of .config/herdr-app/keys.json"
  assert_eq "$(cat "$HOME"/.kdesk-backup/*/.config/herdr-app/keys.json)" "machine keys"
  assert_eq "$(cat "$HOME"/.kdesk-backup/*/.config/nvim/init.lua)" "machine nvim"
  assert_eq "$(cat "$HOME/.config/herdr-app/mods/mine-only/main.js")" "keep me"
  assert_eq "$(cat "$HOME/.config/herdr-app/mods/my mod/main view.js")" "content of .config/herdr-app/mods/my mod/main view.js"
  [ -L "$HOME/.config/herdr-app/mods/my mod/link.js" ] || fail "symlink not restored"
  [ -x "$HOME/.config/herdr-app/mods/my mod/run.sh" ] || fail "exec bit not restored"
  assert_eq "$(kgit status --porcelain --untracked-files=no)" "" "work tree matches HEAD"
}

test_restore_is_idempotent() {
  new_machine
  put .config/herdr-app/keys.json "machine keys"
  kd restore >/dev/null || fail "first restore"
  local before count
  count="$(backup_count)"
  before="$(tree_hash "$HOME/.config")"
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(backup_count)" "$count" "no new backup"
  assert_eq "$(tree_hash "$HOME/.config")" "$before"
}

test_restore_moves_aside_a_directory_or_file_in_the_way() {
  new_machine
  put .config/herdr-app/keys.json/inside "directory in the way"
  put .config/nvim/lua "file in the way"
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME"/.kdesk-backup/*/.config/herdr-app/keys.json/inside)" "directory in the way"
  assert_eq "$(cat "$HOME"/.kdesk-backup/*/.config/nvim/lua)" "file in the way"
  assert_exists "$HOME/.config/nvim/lua/config/options.lua"
}

test_restore_writes_through_a_symlinked_config_directory() {
  new_machine
  mkdir -p "$HOME/dotfiles/nvim"
  mkdir -p "$HOME/.config"
  ln -s "$HOME/dotfiles/nvim" "$HOME/.config/nvim"
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  [ -L "$HOME/.config/nvim" ] || fail "the user's directory link was replaced"
  assert_exists "$HOME/dotfiles/nvim/init.lua"
}

test_restore_ignores_paths_the_manifest_does_not_allow() {
  new_machine
  local blob
  blob="$(echo evil | kgit hash-object -w --stdin)"
  kgit read-tree HEAD
  kgit update-index --add --cacheinfo "100644,$blob,.zshrc"
  kgit update-ref HEAD "$(kgit commit-tree -p HEAD -m x "$(kgit write-tree)")"
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_missing "$HOME/.zshrc"
  assert_contains "$OUT" ".zshrc"
}

test_restore_merges_notes_without_touching_other_keys() {
  new_machine
  put .local/share/kdesk/notes.json '{"omarchy-notes.scope":"space","omarchy-notes.items":[{"text":"buy milk"}]}'
  put .config/herdr-app/shared.json '{"launch.last":"zsh","omarchy-notes.scope":"old"}'
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  local shared="$HOME/.config/herdr-app/shared.json"
  assert_eq "$(jq -r '."launch.last"' "$shared")" zsh
  assert_eq "$(jq -r '."omarchy-notes.scope"' "$shared")" space
  assert_eq "$(jq -r '."omarchy-notes.items"[0].text' "$shared")" "buy milk"
  assert_contains "$(cat "$HOME"/.kdesk-backup/*/.config/herdr-app/shared.json)" '"old"'
  assert_not_contains "$OUT" "buy milk" "note text must never be printed"
}

test_restore_creates_shared_json_when_missing() {
  new_machine
  put .local/share/kdesk/notes.json '{"omarchy-notes.scope":"space","omarchy-notes.items":[{"text":"buy milk"}]}'
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(jq -r '."omarchy-notes.scope"' "$HOME/.config/herdr-app/shared.json")" space
}

test_restore_leaves_notes_alone_while_herdr_runs() {
  new_machine
  put .local/share/kdesk/notes.json '{"omarchy-notes.scope":"space","omarchy-notes.items":[{"text":"buy milk"}]}'
  put .config/herdr-app/shared.json '{"launch.last":"zsh"}'
  export STUB_PGREP_EXIT=0
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/herdr-app/shared.json")" '{"launch.last":"zsh"}'
  assert_contains "$OUT" "Herdr is running"
}

test_save_is_refused_before_restore() {
  new_machine
  run kd save --yes
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "kdesk restore"
  kd init >/dev/null
  run kd save --yes
  assert_eq "$RC" 1 "init must not unlock a cloned repository ($OUT)"
  kd restore >/dev/null || fail restore
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "Nothing to save"
}

test_restored_machine_has_hook_and_config() {
  new_machine
  kd restore >/dev/null || fail restore
  assert_exists "$HOME/.kdesk.git/hooks/pre-commit"
  assert_eq "$(kgit config status.showUntrackedFiles)" no
}
