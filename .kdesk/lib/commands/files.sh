# Lists the repository content as the next save would leave it. Works before
# `kdesk init` too, without writing anything in HOME.
cmd_files() {
  local path count=0
  ui_no_arguments files "$@"
  tmp_init || return 1
  if ! repo_exists; then
    KDESK_GIT_DIR="$KDESK_TMP/preview.git"
    git init -q --bare "$KDESK_GIT_DIR" || return 1
    manifest_git_exclude >"$KDESK_GIT_DIR/info/exclude" || return 1
  fi
  repo_check_links || return 1
  repo_present_files >"$KDESK_TMP/present" || {
    ui_error "could not list the files"
    return 1
  }
  LC_ALL=C sort -z -u "$KDESK_TMP/present" >"$KDESK_TMP/files" || return 1
  while IFS= read -r -d '' path; do
    printf '%s\n' "$path"
    count=$((count + 1))
  done <"$KDESK_TMP/files"
  printf '%s files\n' "$count" >&2
}
