# kdesk check: finds now what Save would refuse (a secret, or a file the
# manifest doesn't allow), so it can be fixed before saving. It stages into a
# throwaway copy of the index: nothing is committed and the real index is untouched.
cmd_check() {
  [ $# -eq 0 ] || {
    ui_error "check takes no arguments (usage: kdesk check)"
    exit 2
  }
  repo_require
  platform_before_read || return 1
  tmp_init || return 1
  local index="$KDESK_TMP/check-index" code=0
  if [ -f "$KDESK_GIT_DIR/index" ]; then
    cp "$KDESK_GIT_DIR/index" "$index" || return 1
  fi
  export GIT_INDEX_FILE="$index"
  repo_stage_manifest || {
    ui_error "could not stage the files to check them"
    unset GIT_INDEX_FILE
    return 1
  }
  if ! repo_has_staged_changes; then
    ui_info "Nothing to save."
  elif secrets_scan_staged; then
    ui_info "Save would go through."
  else
    ui_error "Save would be refused. Remove the secret, or add a false positive to manifest/secrets-allow."
    code=1
  fi
  unset GIT_INDEX_FILE
  return $code
}
