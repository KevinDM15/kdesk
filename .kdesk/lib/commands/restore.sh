# True when the file in HOME already matches the repository entry.
restore_matches() {
  local mode="$1" sha="$2" dest="$3"
  if [ "$mode" = 120000 ]; then
    [ -L "$dest" ] && [ "$(readlink "$dest")" = "$(repo_git cat-file blob "$sha")" ]
    return
  fi
  [ -f "$dest" ] && [ ! -L "$dest" ] || return 1
  [ "$(repo_git hash-object --no-filters "$dest")" = "$sha" ] || return 1
  if [ "$mode" = 100755 ]; then [ -x "$dest" ]; else [ ! -x "$dest" ]; fi
}

# Moves aside anything that is not a directory where one is needed. A link that
# points to a directory is the user's choice and is written through.
restore_clear_parents() {
  local rest="$1" prefix="" part
  while [ "${rest#*/}" != "$rest" ]; do
    part="${rest%%/*}"
    rest="${rest#*/}"
    prefix="${prefix:+$prefix/}$part"
    if [ ! -d "$HOME/$prefix" ] && { [ -e "$HOME/$prefix" ] || [ -L "$HOME/$prefix" ]; }; then
      backup_move "$prefix" || return 1
    fi
  done
}

restore_file() {
  local mode="$1" sha="$2" path="$3" dest="$HOME/$3" tmp target
  restore_clear_parents "$path" || return 1
  if restore_matches "$mode" "$sha" "$dest"; then
    RESTORE_SAME=$((RESTORE_SAME + 1))
    return 0
  fi
  mkdir -p "$(dirname "$dest")" || return 1
  if [ -d "$dest" ] && [ ! -L "$dest" ]; then
    backup_move "$path" || return 1
  elif [ -e "$dest" ] || [ -L "$dest" ]; then
    backup_copy "$path" || return 1
  fi
  if [ "$mode" = 120000 ]; then
    target="$(repo_git cat-file blob "$sha")" || return 1
    rm -f "${dest:?}" && ln -s "$target" "$dest" || return 1
  else
    tmp="$(mktemp "$(dirname "$dest")/.kdesk-restore.XXXXXX")" || return 1
    if repo_git cat-file blob "$sha" >"$tmp"; then
      if [ "$mode" = 100755 ]; then chmod 755 "$tmp"; else chmod 644 "$tmp"; fi
      # A link at the destination is replaced, not followed (it was backed up).
      [ -L "$dest" ] && rm -f "${dest:?}"
      mv -f "$tmp" "$dest" || return 1
    else
      rm -f "${tmp:?}"
      return 1
    fi
  fi
  RESTORE_WRITTEN=$((RESTORE_WRITTEN + 1))
}

cmd_restore() {
  local entry meta path mode sha failed=0
  ui_no_arguments restore "$@"
  repo_require
  repo_update_from_remote || return 1
  if ! repo_has_commits; then
    ui_error "the repository has no saved files yet"
    return 1
  fi
  repo_configure && repo_reset_index && tmp_init || return 1
  repo_git ls-tree -r -z --full-tree HEAD >"$KDESK_TMP/tree" || return 1
  RESTORE_WRITTEN=0
  RESTORE_SAME=0
  while IFS= read -r -d '' entry; do
    meta="${entry%%$'\t'*}"
    path="${entry#*$'\t'}"
    mode="${meta%% *}"
    sha="${meta##* }"
    if ! manifest_allows "$path"; then
      ui_warn "not restored, the manifest does not allow it: $path"
      continue
    fi
    restore_file "$mode" "$sha" "$path" || {
      ui_error "could not restore $path"
      failed=1
    }
  done <"$KDESK_TMP/tree"
  ui_info "Restored $RESTORE_WRITTEN files, $RESTORE_SAME already up to date."
  [ $failed = 0 ] && repo_mark_restored
  platform_after_restore
  notes_merge || failed=1
  [ -n "$KDESK_BACKUP_DIR" ] && ui_info "Previous files were copied to $KDESK_BACKUP_DIR"
  repo_git update-index -q --refresh >/dev/null 2>&1
  return $failed
}
