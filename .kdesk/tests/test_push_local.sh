# A copy installed from someone else's repository: saves stay on this computer, without an error, and the owner's
# own pushes keep working.
deny_pushes() { # the remote answers like GitHub to someone who is not a collaborator
  mkdir -p "$SANDBOX/remote.git/hooks"
  printf '#!/bin/sh\necho "Permission to owner/kdesk.git denied to visitor." >&2\nexit 1\n' >"$SANDBOX/remote.git/hooks/pre-receive"
  chmod +x "$SANDBOX/remote.git/hooks/pre-receive"
}
allow_pushes() { rm -f "$SANDBOX/remote.git/hooks/pre-receive"; }

test_a_save_to_a_repository_that_is_not_yours_stays_local() {
  saved_machine
  deny_pushes
  put .config/nvim/init.lua "my own change"
  run kd save --yes --push "mine"
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "Saved on this computer"
  assert_not_contains "$OUT" "push failed"
  assert_eq "$(kgit log -1 --format=%s)" mine
  assert_exists "$HOME/.kdesk.git/kdesk-local-only"
  assert_no_line "$(git --git-dir="$SANDBOX/remote.git" log --format=%s main)" mine
}

test_a_later_push_that_works_clears_local_only() {
  saved_machine
  deny_pushes
  put .config/nvim/init.lua "one"
  kd save --yes --push "one" >/dev/null 2>&1 || fail "first save"
  allow_pushes
  put .config/nvim/init.lua "two"
  run kd save --yes --push "two"
  assert_eq "$RC" 0 "$OUT"
  assert_missing "$HOME/.kdesk.git/kdesk-local-only"
  assert_line "$(git --git-dir="$SANDBOX/remote.git" log --format=%s main)" two
}

test_other_push_failures_are_still_errors() {
  saved_machine
  kgit remote set-url origin "$SANDBOX/gone.git"
  put .config/nvim/init.lua "x"
  run kd save --yes --push "x"
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "push failed"
  assert_missing "$HOME/.kdesk.git/kdesk-local-only"
}

test_a_sign_in_problem_saves_locally_but_keeps_offering_the_push() {
  saved_machine
  mkdir -p "$SANDBOX/remote.git/hooks"
  printf '#!/bin/sh\necho "git@github.com: Permission denied (publickey)." >&2\nexit 1\n' >"$SANDBOX/remote.git/hooks/pre-receive"
  chmod +x "$SANDBOX/remote.git/hooks/pre-receive"
  put .config/nvim/init.lua "owner change"
  run kd save --yes --push "owner"
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "Saved on this computer"
  assert_contains "$OUT" "gh auth login"
  assert_missing "$HOME/.kdesk.git/kdesk-local-only"
}

chip_script() { # the top bar chip's status script (mods/omarchy-kdesk/state.js)
  local node
  node="$(PATH="$PATH:/opt/homebrew/bin:/usr/local/bin" command -v node)" || return 1
  "$node" -e 'import(process.argv[1]).then(m => process.stdout.write(m.SCRIPT))' "$KDESK_SRC/../.config/herdr-app/mods/omarchy-kdesk/state.js"
}

test_moving_to_your_own_fork_drops_local_only() {
  local script
  script="$(chip_script)" || return 0 # no node here: nothing to run the chip's script with
  [ -n "$script" ] || fail "empty chip script"
  saved_machine
  deny_pushes
  put .config/nvim/init.lua "mine"
  kd save --yes --push "mine" >/dev/null 2>&1 || fail "save"
  run /bin/sh -c "$script"
  assert_line "$OUT" local "refused by this repository: local"
  git init -q --bare "$SANDBOX/fork.git"
  kgit remote set-url origin "$SANDBOX/fork.git"
  run /bin/sh -c "$script"
  assert_no_line "$OUT" local "the mark was about the old repository"
}
