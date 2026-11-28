saved_once() {
  fake_setup
  mkdir -p "$HOME/dev/mymod"
  echo 'outside code' >"$HOME/dev/mymod/main.js"
  put ".config/herdr-app/mods/mymod/main.js" "inside code"
  kd init >/dev/null
  kd save --yes >/dev/null || fail "save"
}

# assert_link_refused <link path relative to HOME>
assert_link_refused() {
  local head
  head="$(kgit rev-parse HEAD)"
  run kd save --yes
  assert_eq "$RC" 1 "save must refuse $1 ($OUT)"
  assert_contains "$OUT" "$1"
  assert_contains "$OUT" "link"
  assert_eq "$(kgit rev-parse HEAD)" "$head" "nothing may be committed"
  assert_eq "$(staged_files)" ""
  run kd files
  [ "$RC" -ne 0 ] || fail "files must refuse too: $OUT"
}

replace_with_link() { # replace_with_link <path relative to HOME> <target>
  mv "$HOME/$1" "$SANDBOX/moved-$(basename "$1")"
  ln -s "$2" "$HOME/$1"
}

test_a_linked_mod_folder_aborts_save() {
  saved_once
  replace_with_link .config/herdr-app/mods/mymod "$HOME/dev/mymod"
  assert_link_refused .config/herdr-app/mods/mymod
}

test_a_linked_nvim_subfolder_aborts_save() {
  saved_once
  replace_with_link .config/nvim/lua "$SANDBOX/moved-lua"
  assert_link_refused .config/nvim/lua
}

test_a_relative_folder_link_aborts_save() {
  saved_once
  ln -s mymod "$HOME/.config/herdr-app/mods/alias"
  assert_link_refused .config/herdr-app/mods/alias
}

test_a_relative_file_link_leaving_the_tracked_paths_aborts_save() {
  saved_once
  replace_with_link .config/herdr-app/mods/mymod/main.js ../../../../dev/mymod/main.js
  assert_link_refused .config/herdr-app/mods/mymod/main.js
}

test_an_absolute_file_link_aborts_save() {
  saved_once
  ln -s "$HOME/.config/nvim/init.lua" "$HOME/.config/herdr-app/mods/mymod/abs.lua"
  assert_link_refused .config/herdr-app/mods/mymod/abs.lua
}

test_a_link_to_an_excluded_file_aborts_save() {
  saved_once
  ln -s ../../shared.json "$HOME/.config/herdr-app/mods/mymod/state.json"
  assert_link_refused .config/herdr-app/mods/mymod/state.json
}

test_a_broken_link_aborts_save() {
  saved_once
  ln -s missing.js "$HOME/.config/herdr-app/mods/mymod/gone.js"
  assert_link_refused .config/herdr-app/mods/mymod/gone.js
}

test_a_tracked_file_replaced_by_a_link_aborts_save() {
  saved_once
  put dev/keys.json "outside keys"
  replace_with_link .config/herdr-app/keys.json "$HOME/dev/keys.json"
  assert_link_refused .config/herdr-app/keys.json
}

test_relative_file_links_between_mods_are_kept() {
  fake_setup
  put .config/herdr-app/mods/gitview/layout.js "shared layout"
  put .config/herdr-app/mods/gitview-tab/main.js "tab"
  ln -s ../gitview/layout.js "$HOME/.config/herdr-app/mods/gitview-tab/layout.js"
  kd init >/dev/null
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$(kgit ls-tree HEAD -- .config/herdr-app/mods/gitview-tab/layout.js)" "120000"
  assert_line "$(committed_files)" ".config/herdr-app/mods/gitview/layout.js"
  run kd files
  assert_eq "$RC" 0 "$OUT"
}

test_links_inside_excluded_folders_are_ignored() {
  saved_once
  ln -s "$HOME/dev/mymod" "$HOME/.config/herdr-app/mods/mymod/node_modules"
  ln -s "$HOME/dev" "$HOME/.config/herdr-app/mods/zz-play"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
}

test_an_unreadable_tracked_folder_aborts_save() {
  [ "$(id -u)" -ne 0 ] || return 0 # root reads any folder: nothing to test
  saved_once
  local head
  head="$(kgit rev-parse HEAD)"
  chmod 000 "$HOME/.config/herdr-app/mods/mymod"
  run kd save --yes
  local rc=$RC out="$OUT"
  chmod 755 "$HOME/.config/herdr-app/mods/mymod"
  assert_eq "$rc" 1 "$out"
  assert_contains "$out" "mods/mymod"
  assert_eq "$(kgit rev-parse HEAD)" "$head"
  assert_line "$(committed_files)" ".config/herdr-app/mods/mymod/main.js"
}
