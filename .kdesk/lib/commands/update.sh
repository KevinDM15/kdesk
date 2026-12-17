# kdesk update: applies what was saved on another computer, and only that. A file also changed here is marked, and
# every file replaced or removed is backed up first. Saves that exist only here are never thrown away.

. "$KDESK_ROOT/lib/commands/restore.sh" || exit 1       # restore_file

# True when the file in HOME is what the repository has as <mode> <sha>, compared the way git stores it.
update_same() {
  local mode="$1" sha="$2" path="$3" dest="$HOME/$3"
  if [ "$mode" = 120000 ]; then
    [ -L "$dest" ] && [ "$(readlink "$dest")" = "$(repo_git cat-file blob "$sha")" ]
    return
  fi
  [ -f "$dest" ] && [ ! -L "$dest" ] && [ "$(repo_git hash-object --path="$path" "$dest")" = "$sha" ]
}

# True when applying would replace work done here: the file is neither what was last saved nor what arrives.
update_changed_here() {
  local status="$1" old_mode="$2" old="$3" mode="$4" new="$5" path="$6"
  if keys_machine_file "$path" && [ -f "$HOME/$path" ] && [ "$status" != A ]; then
    # This machine's copy is the saved one rewritten for it (keys_for_linux): only what differs from that is work.
    ! update_same "$old_mode" "$old" "$path" &&
      ! repo_git cat-file blob "$old" | jq -f "$KDESK_ROOT/lib/keys.jq" 2>/dev/null | cmp -s - "$HOME/$path"
    return
  fi
  case "$status" in
    A) { [ -e "$HOME/$path" ] || [ -L "$HOME/$path" ]; } && ! update_same "$mode" "$new" "$path" ;;
    D) { [ -e "$HOME/$path" ] || [ -L "$HOME/$path" ]; } && ! update_same "$old_mode" "$old" "$path" ;;
    *) ! update_same "$old_mode" "$old" "$path" && ! update_same "$mode" "$new" "$path" ;;
  esac
}

# update_apply <manifest|delete|rest>. The manifest goes first: it says what may be touched, so a file the other
# computer stopped tracking stays here. Removals go before the other files: after a rename that only changes case, on a
# disk that ignores case, removing the old name later would take the new file with it.
update_apply() {
  local meta path old_mode mode old new status kind
  while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
    read -r old_mode mode old new status <<<"${meta#:}"
    case "$status $path" in
      "D "*) kind=delete ;;
      *" .kdesk/manifest/"*) kind=manifest ;;
      *) kind=rest ;;
    esac
    [ "$kind" = "$1" ] || continue
    if ! manifest_allows "$path"; then
      ui_warn "not applied, the manifest does not allow it: $path"
      continue
    fi
    if [ "$status" = D ]; then
      if [ -e "$HOME/$path" ] || [ -L "$HOME/$path" ]; then
        backup_move "$path" || return 1
      fi
      platform_after_delete "$path" || return 1
    else
      restore_file "$mode" "$new" "$path" || { ui_error "could not update $path"; return 1; }
    fi
    UPDATE_COUNT=$((UPDATE_COUNT + 1))
  done <"$KDESK_TMP/incoming"
}

cmd_update() {
  local check=0 yes=0 arg remote here there meta path old_mode mode old new status label mark
  for arg in "$@"; do
    case "$arg" in
      --check) check=1 ;;
      --yes) yes=1 ;;
      *) ui_error "kdesk update: unknown argument '$arg' (see: kdesk help)"; exit 2 ;;
    esac
  done
  repo_require
  # Only on top of a restored setup: a few files applied to an empty one would pass for the whole, and the next save
  # would drop everything else.
  if ! repo_has_commits || ! repo_is_restored; then
    ui_error "this computer does not have the setup yet: run kdesk restore first"
    return 1
  fi
  remote="$(repo_remote)"
  [ -n "$remote" ] || { ui_error "no remote to update from"; return 1; }
  platform_before_read
  if ! GIT_TERMINAL_PROMPT=0 repo_git fetch -q "$remote" "+refs/heads/main:refs/remotes/$remote/main" </dev/null 2>/dev/null; then
    ui_error "could not reach $remote"
    return 1
  fi
  here="$(repo_git rev-parse HEAD)" || return 1
  there="$(repo_git rev-parse -q --verify "refs/remotes/$remote/main")" || there="$here"
  if repo_git merge-base --is-ancestor "$there" "$here"; then
    echo "Already up to date."
    return 0
  fi
  if ! repo_git merge-base --is-ancestor "$here" "$there"; then
    ui_error "this computer has saves that are not on $remote, and $remote has others: nothing was changed"
    return 1
  fi
  repo_configure && tmp_init || return 1
  repo_git diff-tree -r -z --no-renames "$here" "$there" >"$KDESK_TMP/incoming" || return 1
  while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
    read -r old_mode mode old new status <<<"${meta#:}"
    case "$status" in A) label=new ;; D) label=deleted ;; *) label=modified ;; esac
    mark=""
    update_changed_here "$status" "$old_mode" "$old" "$mode" "$new" "$path" && mark=" (changed here)"
    printf '%-9s %s%s\n' "$label" "$path" "$mark"
  done <"$KDESK_TMP/incoming"
  [ $check = 0 ] || return 0
  if [ $yes = 0 ]; then
    ui_confirm "Apply these updates? Replaced files are backed up first." || return 0
  fi
  UPDATE_COUNT=0
  RESTORE_WRITTEN=0
  RESTORE_SAME=0
  update_apply manifest && manifest_load && update_apply delete && update_apply rest || return 1
  repo_git update-ref refs/heads/main "$there" "$here" && repo_reset_index || return 1
  if ! platform_after_restore; then
    repo_git update-ref refs/heads/main "$here" "$there" && repo_reset_index
    ui_error "the update did not finish: run kdesk update again"
    return 1
  fi
  repo_git update-index -q --refresh >/dev/null 2>&1
  echo "Updated $UPDATE_COUNT file$([ $UPDATE_COUNT = 1 ] || echo s)."
  [ -z "$KDESK_BACKUP_DIR" ] || ui_info "Previous files were copied to $KDESK_BACKUP_DIR"
}
