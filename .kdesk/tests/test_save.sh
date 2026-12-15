test_init_creates_repo_and_is_idempotent() {
  run kd init
  assert_eq "$RC" 0 "init exit ($OUT)"
  assert_exists "$HOME/.kdesk.git/hooks/pre-commit"
  assert_eq "$(kgit config status.showUntrackedFiles)" no
  assert_eq "$(kgit symbolic-ref --short HEAD)" main
  assert_contains "$(cat "$HOME/.kdesk.git/info/exclude")" "node_modules"
  run kd init
  assert_eq "$RC" 0 "second init ($OUT)"
  assert_eq "$(commit_count)" 0
}

test_save_commits_every_tracked_file() {
  fake_setup
  kd init >/dev/null
  run kd save "first save" --yes
  assert_eq "$RC" 0 "save ($OUT)"
  local files path
  files="$(committed_files)"
  while IFS= read -r path; do assert_line "$files" "$path"; done <<LIST
$TRACKED_FIXTURES
LIST
  assert_line "$files" ".kdesk/bin/kdesk"
  assert_line "$files" ".kdesk/manifest/tracked"
  assert_line "$files" ".github/README.md"
  assert_no_line "$files" ".local/share/kdesk/notes.json" "notes stay on this computer"
  assert_eq "$(kgit log -1 --format=%s)" "first save"
}

test_save_never_stages_excluded_or_shipped_files() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  local files path
  files="$(committed_files)"
  while IFS= read -r path; do assert_no_line "$files" "$path" "excluded file committed"; done <<LIST
$EXCLUDED_FIXTURES
LIST
}

test_save_never_stages_files_outside_the_manifest() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  local files path
  files="$(committed_files)"
  while IFS= read -r path; do assert_no_line "$files" "$path"; done <<LIST
$OUTSIDE_FIXTURES
.gitconfig
LIST
  [ -z "$(printf '%s\n' "$files" | grep -v -e '^\.config/herdr-app/' -e '^\.config/nvim/' -e '^\.kdesk/' -e '^\.github/README\.md$')" ] ||
    fail "unexpected paths: $files"
}

test_save_drops_files_staged_by_hand_outside_the_manifest() {
  fake_setup
  kd init >/dev/null
  kgit add -f -- "$HOME/Documents/diary.txt" "$HOME/.config/herdr-app/view.json"
  run kd save --yes
  assert_eq "$RC" 0 "save ($OUT)"
  assert_no_line "$(committed_files)" "Documents/diary.txt"
  assert_no_line "$(committed_files)" ".config/herdr-app/view.json"
  assert_exists "$HOME/Documents/diary.txt"
}

test_save_untracks_a_file_that_is_now_excluded_but_keeps_it_on_disk() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  printf '*.webp\n' >>"$HOME/.kdesk/manifest/excluded"
  run kd save --yes
  assert_eq "$RC" 0 "save ($OUT)"
  assert_no_line "$(committed_files)" ".config/herdr-app/backgrounds/omarchy/wall one.webp"
  assert_exists "$HOME/.config/herdr-app/backgrounds/omarchy/wall one.webp"
}

test_save_records_deletions() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  rm "$HOME/.config/herdr-app/themes/nord.json"
  run kd save --yes
  assert_eq "$RC" 0 "save ($OUT)"
  assert_no_line "$(committed_files)" ".config/herdr-app/themes/nord.json"
}

test_save_keeps_symlinks_and_odd_names() {
  fake_setup
  put ".config/herdr-app/mods/my mod/-dash [1].js"
  ln -s "main view.js" "$HOME/.config/herdr-app/mods/my mod/link.js"
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  assert_line "$(committed_files)" ".config/herdr-app/mods/my mod/-dash [1].js"
  assert_contains "$(kgit ls-tree -r HEAD -- ".config/herdr-app/mods/my mod/link.js")" "120000"
}

test_save_shows_the_files_and_reports_nothing_to_do() {
  fake_setup
  kd init >/dev/null
  run kd save --yes
  assert_contains "$OUT" ".config/nvim/init.lua"
  run kd save --yes
  assert_eq "$RC" 0
  assert_contains "$OUT" "Nothing to save"
  assert_eq "$(commit_count)" 1
}

test_save_without_confirmation_changes_nothing() {
  fake_setup
  kd init >/dev/null
  run kd save
  assert_eq "$RC" 1 "non-interactive save without --yes ($OUT)"
  assert_contains "$OUT" "--yes"
  assert_eq "$(commit_count)" 0
  assert_eq "$(staged_files)" ""
  export KDESK_INTERACTIVE=1
  OUT="$(echo n | kd save 2>&1)"
  RC=$?
  assert_eq "$RC" 1 "declined save ($OUT)"
  assert_eq "$(commit_count)" 0
  assert_eq "$(staged_files)" ""
}

test_save_never_pushes_unless_asked() {
  fake_setup
  kd init >/dev/null
  git init -q --bare "$SANDBOX/remote.git"
  kgit remote add origin "$SANDBOX/remote.git"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(git --git-dir="$SANDBOX/remote.git" for-each-ref)" "" "must not push"
  run kd save --yes --push
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$(git --git-dir="$SANDBOX/remote.git" for-each-ref)" "refs/heads/main"
}

test_save_push_needs_a_yes_when_interactive() {
  fake_setup
  kd init >/dev/null
  git init -q --bare "$SANDBOX/remote.git"
  kgit remote add origin "$SANDBOX/remote.git"
  export KDESK_INTERACTIVE=1
  OUT="$(printf 'y\nn\n' | kd save 2>&1)" || fail "save: $OUT"
  assert_eq "$(commit_count)" 1
  assert_eq "$(git --git-dir="$SANDBOX/remote.git" for-each-ref)" ""
  OUT="$(echo y | kd save 2>&1)" || fail "push: $OUT"
  assert_contains "$(git --git-dir="$SANDBOX/remote.git" for-each-ref)" "refs/heads/main"
}

test_save_rejects_unknown_and_conflicting_options() {
  fake_setup
  kd init >/dev/null
  run kd save --force --yes
  assert_eq "$RC" 2 "$OUT"
  run kd save --yes --push --no-push
  assert_eq "$RC" 2 "$OUT"
  assert_eq "$(commit_count)" 0
}

test_save_without_a_repository_explains_init() {
  run kd save --yes
  assert_eq "$RC" 1
  assert_contains "$OUT" "kdesk init"
}

test_files_lists_exactly_what_save_commits() {
  fake_setup
  local before listed
  before="$(tree_hash "$HOME")"
  listed="$(kd files 2>/dev/null)" || fail "files without a repository"
  assert_eq "$(tree_hash "$HOME")" "$before" "files must not change HOME"
  assert_missing "$HOME/.kdesk.git"
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  assert_eq "$listed" "$(committed_files | LC_ALL=C sort)"
  assert_eq "$(kd files 2>/dev/null)" "$listed"
}

test_status_and_diff_show_only_manifest_paths() {
  fake_setup
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  run kd status
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "No changes"
  put .config/nvim/init.lua "changed line"
  put ".config/herdr-app/mods/new mod/main.js" "brand new line"
  put .config/herdr-app/view.json "noise"
  put Documents/new.txt "private"
  run kd status
  assert_contains "$OUT" ".config/nvim/init.lua"
  assert_contains "$OUT" ".config/herdr-app/mods/new mod/main.js"
  assert_not_contains "$OUT" "view.json"
  assert_not_contains "$OUT" "Documents"
  run kd diff
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "+changed line"
  assert_contains "$OUT" "+brand new line"
  assert_not_contains "$OUT" "private"
  assert_not_contains "$OUT" "noise"
  assert_eq "$(staged_files)" "" "diff must not stage"
}

test_help_and_unknown_commands() {
  run kd help
  assert_eq "$RC" 0
  local command
  for command in init status diff files save restore install help; do
    assert_contains "$OUT" "kdesk $command"
  done
  run kd
  assert_eq "$RC" 0
  run kd bogus
  assert_eq "$RC" 2
  run kd status --bogus
  assert_eq "$RC" 2
  run kd restore --bogus
  assert_eq "$RC" 2
}

# The Spotify mod paints the accent with each cover (colors.accent in settings.json) and records it in shared.json;
# kdesk saves the person's own accent instead, so songs are not changes. A hand-made accent is still saved.
spotify_accent() { # spotify_accent <mine> [orig]
  local orig=null
  [ -n "${2:-}" ] && orig="\"$2\""
  put .config/herdr-app/shared.json "{\"omarchy-spotify.accent\":{\"mine\":\"$1\",\"orig\":$orig}}"
}
settings_with_accent() { put .config/herdr-app/settings.json "{
  \"theme\": \"graphite\",
  \"colors\": {
    \"accent\": \"$1\"
  }
}"; }

test_save_keeps_the_own_accent_not_the_cover_one() {
  fake_setup
  kd init >/dev/null
  settings_with_accent "#222222"
  spotify_accent "#222222" "#111111"
  kd save --yes >/dev/null || fail "save"
  assert_contains "$(kgit show HEAD:.config/herdr-app/settings.json)" '"accent": "#111111"' "the own accent is saved"
  settings_with_accent "#333333"
  spotify_accent "#333333" "#111111"
  assert_eq "$(kd status 2>&1)" "No changes since the last save." "a new cover is not a change"
  settings_with_accent "#444444"
  assert_contains "$(kd status 2>&1)" "settings.json" "an accent set by hand is a change"
}

# Herdr writes shared.json seconds after the mod writes settings.json, so the mod also notes the accent in
# spotify-accent.json before each write ({mine, prev, orig}); a song change seen in that gap is still not a change.
spotify_mark() { # spotify_mark <mine> <prev> [orig]
  local orig=null
  [ -n "${3:-}" ] && orig="\"$3\""
  put .config/herdr-app/spotify-accent.json "{\"mine\":\"$1\",\"prev\":\"$2\",\"orig\":$orig}"
}

test_status_ignores_a_cover_accent_before_herdr_records_it() {
  fake_setup
  kd init >/dev/null
  settings_with_accent "#222222"
  spotify_accent "#222222" "#111111"
  kd save --yes >/dev/null || fail "save"
  spotify_mark "#333333" "#222222" "#111111"
  assert_eq "$(kd status 2>&1)" "No changes since the last save." "noted, not yet written"
  settings_with_accent "#333333"
  assert_eq "$(kd status 2>&1)" "No changes since the last save." "written, shared.json still on the old cover"
  settings_with_accent "#444444"
  assert_contains "$(kd status 2>&1)" "settings.json" "an accent set by hand is still a change"
}

# A cover accent that adds the colors block makes the file bigger: git takes a new size as a change without running
# the filter, so status must look at the content.
test_status_ignores_a_cover_accent_that_changes_the_file_size() {
  fake_setup
  put .config/herdr-app/settings.json '{
  "theme": "graphite"
}'
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
  assert_eq "$(kd status 2>&1)" "No changes since the last save." "saved"
  settings_with_accent "#333333"
  spotify_mark "#333333" ""
  assert_eq "$(kd status 2>&1)" "No changes since the last save." "a cover accent with a colors block of its own"
  settings_with_accent "#444444"
  assert_contains "$(kd status 2>&1)" "settings.json" "an accent set by hand is still a change"
}

test_save_without_an_own_accent_saves_none() {
  fake_setup
  kd init >/dev/null
  settings_with_accent "#222222"
  spotify_accent "#222222"
  kd save --yes >/dev/null || fail "save"
  assert_eq "$(kgit show HEAD:.config/herdr-app/settings.json)" '{
  "theme": "graphite"
}' "no colors block at all"
}
