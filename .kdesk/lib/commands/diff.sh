diff_page() {
  if [ -t 1 ]; then ${PAGER:-less -FRX}; else cat; fi
}

# Compares HOME with the last save using a throwaway index, where new files are
# added as "intent to add" so one git diff shows them too. The real index is
# never touched.
diff_prepare_index() {
  local path
  export GIT_INDEX_FILE="$KDESK_TMP/diff-index"
  if repo_has_commits; then
    repo_git read-tree HEAD || return 1
    repo_git update-index -q --refresh >/dev/null
  else
    repo_git read-tree --empty || return 1
  fi
  repo_git --literal-pathspecs ls-files -z --others --exclude-standard -- \
    "${MANIFEST_TRACKED[@]}" >"$KDESK_TMP/untracked" || return 1
  while IFS= read -r -d '' path; do
    case "$path" in */) continue ;; esac
    manifest_allows "$path" && ! keys_machine_file "$path" && printf '%s\0' "$path"
  done <"$KDESK_TMP/untracked" >"$KDESK_TMP/new"
  [ -s "$KDESK_TMP/new" ] || return 0
  repo_git --literal-pathspecs add --intent-to-add \
    --pathspec-from-file="$KDESK_TMP/new" --pathspec-file-nul
}

diff_print() {
  local path color="$1" changed=()
  diff_prepare_index || return 1
  repo_git diff --name-only -z --no-renames >"$KDESK_TMP/changed" || return 1
  while IFS= read -r -d '' path; do
    manifest_allows "$path" && ! keys_machine_file "$path" && changed[${#changed[@]}]="$path"
  done <"$KDESK_TMP/changed"
  [ ${#changed[@]} -gt 0 ] || return 0
  repo_git --literal-pathspecs diff --color="$color" --no-renames -- "${changed[@]}"
}

cmd_diff() {
  local color=never
  ui_no_arguments diff "$@"
  repo_require
  platform_before_read
  tmp_init || return 1
  [ -t 1 ] && color=always
  diff_print "$color" | diff_page
}
