cmd_init() {
  ui_no_arguments init "$@"
  if repo_exists; then
    ui_info "Repository already exists: $KDESK_GIT_DIR"
  else
    repo_create || return 1
    ui_info "Created $KDESK_GIT_DIR"
  fi
  repo_configure || return 1
  # With nothing saved yet there is nothing a save could delete.
  repo_has_commits || repo_mark_restored
  if ! repo_is_restored; then
    ui_info "This repository's files are not in HOME yet. Run: kdesk restore"
  fi
}
