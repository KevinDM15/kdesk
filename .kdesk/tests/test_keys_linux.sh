# On Linux the platform key (cmd, the Super key there) becomes Ctrl+Shift, as Linux programs use; the saved
# keys.json (the Mac one) is never replaced by the converted copy.
MAC_KEYS='{"global":{"cmd-t":"tab.new","cmd-d":"pane.split:right","cmd-shift-d":"pane.split:down","cmd-shift-c":"mod.open:claude","ctrl-tab":"tab.next","cmd-alt-]":"space.next","cmd-shift-]":"tab.next","cmd-alt-shift-]":"space.last","cmd-alt-shift-d":{"command":"layout.resize","args":{"px":240}}},"terminal":{"cmd-c":"terminal.copy","cmd-v":"terminal.paste","ctrl-v":"terminal.paste_image"}}'
KEYS=".config/herdr-app/keys.json"

linux_machine() { # machine A saved MAC_KEYS; a new Linux machine cloned it
  saved_machine
  put "$KEYS" "$MAC_KEYS"
  kd save --yes --push >/dev/null || fail "save keys on machine A"
  new_home "$SANDBOX/new linux"
  git clone -q --bare "$SANDBOX/remote.git" "$HOME/.kdesk.git"
  install_tooling
  export KDESK_PLATFORM=linux KDESK_PKG_MANAGER=apt
}

key() { jq -r --arg s "$1" --arg k "$2" '.[$s][$k] // "none" | if type == "object" then .command else . end' "$HOME/$KEYS"; }

test_linux_restore_turns_cmd_into_ctrl_shift() {
  linux_machine
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(key terminal ctrl-shift-c)" terminal.copy
  assert_eq "$(key terminal ctrl-shift-v)" terminal.paste
  assert_eq "$(key terminal ctrl-v)" terminal.paste_image
  assert_eq "$(key global ctrl-shift-t)" tab.new
  assert_eq "$(key global ctrl-shift-d)" pane.split:right
  assert_eq "$(key global ctrl-alt-shift-d)" pane.split:down "taken: one more modifier"
  assert_eq "$(key global ctrl-alt-shift-c)" mod.open:claude "Ctrl+Shift+C copies in a terminal"
  assert_eq "$(key global ctrl-tab)" tab.next
  assert_eq "$(key global ctrl-shift-])" tab.next
  assert_eq "$(key global ctrl-alt-shift-])" space.next
  assert_eq "$(key global ctrl-alt-shift-d)" pane.split:down
  assert_eq "$(key global cmd-alt-shift-])" space.last "no free combination: stays on Super"
  assert_eq "$(key global cmd-alt-shift-d)" layout.resize "objects keep their arguments"
  assert_eq "$(key global cmd-t)" none
  assert_contains "$OUT" "Ctrl+Shift"
  assert_contains "$OUT" "cmd-alt-shift-]"
}

test_linux_keeps_the_saved_mac_keys() {
  linux_machine
  kd restore >/dev/null || fail restore
  assert_eq "$(kd status 2>&1)" "No changes since the last save."
  run kd save --yes
  assert_eq "$(kgit show "HEAD:$KEYS" | jq -r '.global["cmd-t"]')" tab.new
  assert_contains "$OUT" "Nothing to save"
  assert_no_line "$(kgit diff --cached --name-only)" "$KEYS"
  assert_no_line "$(kd diff 2>&1)" "$KEYS"
}

test_macos_restore_leaves_the_keys_alone() {
  linux_machine
  export KDESK_PLATFORM=macos
  kd restore >/dev/null || fail restore
  assert_eq "$(key global cmd-t)" tab.new
  assert_eq "$(key global ctrl-shift-t)" none
}

test_linux_save_works_when_keys_json_was_deleted() {
  linux_machine
  kd restore >/dev/null || fail restore
  rm -f "$HOME/$KEYS"
  put .config/nvim/init.lua "changed on linux"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(kgit show "HEAD:$KEYS" | jq -r '.global["cmd-t"]')" tab.new "the saved keys stay"
  assert_eq "$(kgit show HEAD:.config/nvim/init.lua)" "changed on linux"
}

test_linux_never_saves_its_keys_when_none_were_saved() {
  linux_machine
  kd restore >/dev/null || fail restore
  kgit rm -q --cached "$KEYS" && kgit -c user.name=t -c user.email=t@t commit -q --no-verify -m "no keys" >/dev/null 2>&1 || fail "drop keys"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_no_line "$(committed_files)" "$KEYS"
}
