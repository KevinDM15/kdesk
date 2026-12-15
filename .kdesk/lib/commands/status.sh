cmd_status() {
  local entry path state shown=0
  ui_no_arguments status "$@"
  repo_require
  platform_before_read          # Herdr for Windows' files into the WSL mirror (nothing on macOS and Linux)
  tmp_init || return 1
  repo_settle_filtered
  repo_git --literal-pathspecs status --porcelain -z --no-renames --untracked-files=all -- \
    "${MANIFEST_TRACKED[@]}" >"$KDESK_TMP/status" || return 1
  while IFS= read -r -d '' entry; do
    path="${entry:3}"
    case "$path" in */) continue ;; esac
    manifest_allows "$path" || continue
    keys_machine_file "$path" && continue
    case "${entry:0:2}" in
      '??' | A?) state="new" ;;
      D? | ?D) state="deleted" ;;
      *) state="modified" ;;
    esac
    printf '%-9s %s\n' "$state" "$path"
    shown=$((shown + 1))
  done <"$KDESK_TMP/status"
  [ $shown -gt 0 ] || ui_info "No changes since the last save."
}
