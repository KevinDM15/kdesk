# kdesk check: tells what Save would refuse, before saving, and changes nothing.

check_plant() { # check_plant <line 2>
  fake_setup
  kd init >/dev/null
  put ".config/herdr-app/mods/my mod/config file.js" "line one
$1
line three"
}

test_check_finds_what_save_would_block() {
  check_plant "const t = '$(fake_github_token)';"
  run kd check
  assert_eq "$RC" 1 "check should fail ($OUT)"
  assert_contains "$OUT" ".config/herdr-app/mods/my mod/config file.js:2"
  assert_not_contains "$OUT" "$(fake_github_token)" "the secret value must not be printed"
  assert_eq "$(commit_count)" 0
  assert_eq "$(staged_files)" "" "nothing may stay staged"
}

test_check_passes_when_save_would_and_saves_nothing() {
  check_plant "const label = 'hello';"
  run kd check
  assert_eq "$RC" 0 "check ($OUT)"
  assert_contains "$OUT" "Save would go through"
  assert_eq "$(commit_count)" 0
  assert_eq "$(staged_files)" "" "nothing may stay staged"
  run kd save --yes
  assert_eq "$RC" 0 "the save check approved goes through ($OUT)"
}

test_check_leaves_staged_files_as_they_were() {
  check_plant "const label = 'hello';"
  kd save --yes >/dev/null || fail "first save"
  put ".config/herdr-app/mods/my mod/config file.js" "changed"
  kgit add -- ".config/herdr-app/mods/my mod/config file.js"
  local before
  before="$(staged_files)"
  run kd check
  assert_eq "$RC" 0 "check ($OUT)"
  assert_eq "$(staged_files)" "$before" "the index is untouched"
}

test_check_takes_no_arguments() {
  fake_setup
  kd init >/dev/null
  run kd check now
  assert_eq "$RC" 2 "usage error ($OUT)"
}
