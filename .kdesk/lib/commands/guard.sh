# Used by the git hooks. Staged files (pre-commit) and the commits about to be
# pushed (pre-push) must be allowed by the manifest and free of secrets.
# Removing files from the repository is always allowed.
guard_staged() {
  local path blocked=0
  repo_git diff --cached --name-only -z --no-renames --diff-filter=AMT >"$KDESK_TMP/guard" || return 1
  while IFS= read -r -d '' path; do
    if ! manifest_allows "$path"; then
      ui_error "blocked: not allowed by the manifest: $(secrets_mask "$path")"
      blocked=1
    fi
  done <"$KDESK_TMP/guard"
  secrets_scan_staged || blocked=1
  return $blocked
}

# git feeds one line per ref: <local ref> <local sha> <remote ref> <remote sha>
guard_push() {
  local local_sha remote_sha blocked=0
  cat >"$KDESK_TMP/refs"
  while read -r _ local_sha _ remote_sha <&3; do
    case "$local_sha" in
      *[!0]*) ;;
      *) continue ;; # deleting a ref sends nothing
    esac
    case "$remote_sha" in
      *[!0]*)
        if repo_git cat-file -e "$remote_sha^{commit}" 2>/dev/null; then
          secrets_scan_commits "$local_sha" "^$remote_sha" || blocked=1
          continue
        fi
        ;;
    esac
    # Unknown remote state: check the whole history.
    secrets_scan_commits "$local_sha" || blocked=1
  done 3<"$KDESK_TMP/refs"
  if [ $blocked = 1 ]; then
    ui_error "push blocked: the commits above are not safe to publish."
    ui_info "To drop commits that are not on the remote (your files stay as they are):" >&2
    ui_info "  git --git-dir=\"\$HOME/.kdesk.git\" reset --soft <last pushed commit>" >&2
    ui_info "  or, if nothing was ever pushed: git --git-dir=\"\$HOME/.kdesk.git\" update-ref -d HEAD" >&2
    ui_info "then run: kdesk save" >&2
  fi
  return $blocked
}

cmd_guard() {
  tmp_init || return 1
  case "${1:-}" in
    "") guard_staged ;;
    push) guard_push ;;
    *)
      ui_error "unknown argument $1"
      return 2
      ;;
  esac
}
