# A second machine gets the saves made elsewhere: kdesk restore (and the installer's restore step) first brings the
# new saves from the remote, moving forward only; saves that exist only on this machine are never thrown away.

two_machines() { # machine A saved and pushed; machine B cloned it and restored. Leaves HOME on B.
  A_HOME="$HOME"
  new_machine
  B_HOME="$HOME"
  kd restore >/dev/null || fail "first restore on B"
}

save_on_a() { # save_on_a <keys.json content>: a new save on machine A, pushed
  export HOME="$A_HOME"
  put .config/herdr-app/keys.json "$1"
  kd save --yes --push >/dev/null || fail "save on A"
  export HOME="$B_HOME"
}

test_restore_brings_the_saves_made_on_another_machine() {
  two_machines
  save_on_a '{"from":"A, later"}'
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_eq "$(cat "$HOME/.config/herdr-app/keys.json")" '{"from":"A, later"}'
  assert_contains "$OUT" "1 new save"
}

test_restore_keeps_saves_that_are_only_here() {
  two_machines
  put .config/herdr-app/programs.json '{"from":"B"}'
  kd save --yes >/dev/null || fail "local save on B"
  local mine
  mine="$(kgit rev-parse HEAD)"
  save_on_a '{"from":"A, later"}'
  run kd restore
  assert_eq "$(kgit rev-parse HEAD)" "$mine" "B's own save is kept"
  assert_contains "$OUT" "not on origin"
  assert_eq "$(cat "$HOME/.config/herdr-app/programs.json")" '{"from":"B"}'
}

test_restore_without_the_remote_still_restores() {
  two_machines
  kgit remote set-url origin "$SANDBOX/gone.git"
  run kd restore
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "could not reach"
}

test_the_installer_restores_again_when_the_remote_has_new_saves() {
  two_machines
  run kd install --dry-run
  assert_contains "$OUT" "already restored"
  save_on_a '{"from":"A, later"}'
  run kd install --dry-run
  assert_not_contains "$OUT" "already restored"
  assert_contains "$OUT" "new saves on origin"
}

test_bootstrap_on_a_machine_with_an_old_clone_brings_the_new_saves_first() {
  two_machines
  save_on_a '{"from":"A, later"}'
  # Every question answered no: kdesk itself never fetches, so only install.sh can have moved the clone (on a real
  # machine the kdesk in an old clone does not know how to fetch at all).
  OUT="$(/bin/bash "$KDESK_SRC/install.sh" "$SANDBOX/remote.git" </dev/null 2>&1)"
  assert_eq "$(kgit rev-parse HEAD)" "$(git --git-dir="$SANDBOX/remote.git" rev-parse main)" "the clone moved forward before kdesk ran"
  assert_contains "$OUT" "1 new save"
}

test_bootstrap_keeps_saves_that_are_only_on_this_machine() {
  two_machines
  put .config/herdr-app/programs.json '{"from":"B"}'
  kd save --yes >/dev/null || fail "local save on B"
  local mine
  mine="$(kgit rev-parse HEAD)"
  save_on_a '{"from":"A, later"}'
  OUT="$(/bin/bash "$KDESK_SRC/install.sh" "$SANDBOX/remote.git" </dev/null 2>&1)"
  assert_eq "$(kgit rev-parse HEAD)" "$mine" "B's own save is kept"
  assert_contains "$OUT" "not on origin"
}
