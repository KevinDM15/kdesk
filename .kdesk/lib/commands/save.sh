save_usage_error() {
  ui_error "$1 (usage: kdesk save [message] [--yes] [--no-push] [--push])"
  exit 2
}

# Commits what the manifest allows. Leaves nothing staged on any failure.
save_commit() {
  repo_stage_manifest || {
    repo_reset_index
    ui_error "could not stage the files; nothing was saved"
    return 1
  }
  if ! repo_has_staged_changes; then
    ui_info "Nothing to save."
    return 0
  fi
  if ! secrets_scan_staged; then
    repo_reset_index
    ui_error "nothing was saved. Remove the secret, or add a false positive to manifest/secrets-allow."
    return 1
  fi
  ui_title "Files in this save"
  repo_git diff --cached --name-status --no-renames
  if [ "$SAVE_YES" != 1 ] && ! ui_confirm "Commit these files?"; then
    repo_reset_index
    ui_info "Nothing was saved. (Use --yes to save without questions.)"
    return 1
  fi
  repo_git commit -q -m "$SAVE_MESSAGE" || {
    repo_reset_index
    ui_error "git commit failed; nothing was saved"
    return 1
  }
  ui_info "Saved: $SAVE_MESSAGE"
}

save_push() {
  local remote url line
  remote="$(repo_remote)"
  if [ -z "$remote" ]; then
    [ "$SAVE_PUSH" != always ] && return 0
    ui_error "there is no remote to push to"
    return 1
  fi
  [ "$SAVE_PUSH" = never ] && return 0
  repo_has_commits || return 0
  if [ "$SAVE_PUSH" != always ]; then
    repo_is_pushed "$remote" && return 0
    if [ "$SAVE_YES" = 1 ]; then
      ui_info "Not pushed (use --push)."
      return 0
    fi
  fi
  url="$(repo_remote_url "$remote")"
  ui_title "Commits to push to $url"
  repo_outgoing "$remote" | while IFS= read -r line; do secrets_mask "$line"; done
  if [ "$SAVE_PUSH" != always ] && ! ui_confirm "Push to $url?"; then
    ui_info "Not pushed."
    return 0
  fi
  repo_push "$remote"
  case $? in
    0) ;;
    3)
      ui_info "Saved on this computer. $url only takes changes from its owner, so yours stay here."
      ui_info "(If it is your repository, sign in with: gh auth login, then save again.)"
      ;;
    4)
      ui_info "Saved on this computer, not pushed: $url asked for a GitHub sign-in."
      ui_info "Sign in (gh auth login, or load your ssh key), then save again to push."
      ;;
    *)
      ui_error "push failed; the commit is kept in the local repository"
      return 1
      ;;
  esac
}

cmd_save() {
  local arg no_push=0 push=0 message=""
  SAVE_YES=0
  for arg in "$@"; do
    case "$arg" in
      --yes) SAVE_YES=1 ;;
      --no-push) no_push=1 ;;
      --push) push=1 ;;
      -*) save_usage_error "unknown option $arg" ;;
      *)
        [ -z "$message" ] || save_usage_error "only one message is accepted (quote it)"
        message="$arg"
        ;;
    esac
  done
  [ $no_push = 1 ] && [ $push = 1 ] && save_usage_error "--push and --no-push contradict each other"
  SAVE_PUSH=ask
  [ $no_push = 1 ] && SAVE_PUSH=never
  [ $push = 1 ] && SAVE_PUSH=always
  SAVE_MESSAGE="${message:-chore: save setup $(date '+%Y-%m-%d %H:%M')}"

  repo_require
  if ! repo_is_restored; then
    ui_error "the repository's files were never put into HOME; run: kdesk restore"
    return 1
  fi
  repo_configure || return 1
  platform_before_read || return 1
  repo_check_links || {
    ui_error "nothing was saved"
    return 1
  }
  notes_export || return 1
  save_commit && save_push
}
