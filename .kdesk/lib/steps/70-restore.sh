step_title() { echo "Restore your files"; }

step_check() {
  if ! repo_exists; then
    STEP_NOTE="nothing to restore, there is no repository at $KDESK_GIT_DIR"
  elif repo_is_restored && ! repo_remote_has_new; then
    STEP_NOTE="already restored (kdesk restore does it again)"
  elif ! repo_has_commits; then
    STEP_NOTE="the repository has no saved files"
  else
    return 1
  fi
}

step_plan() {
  repo_remote_has_new && echo "bring the new saves on $(repo_remote), then:"
  echo "copy the saved files into HOME, backing up what exists, and merge the notes"
}

step_run() {
  # The guard hooks go in even when the restore is declined.
  repo_configure || return 1
  ui_confirm "Restore your files now? Existing ones are backed up first." || return 2
  . "$KDESK_ROOT/lib/commands/restore.sh" && cmd_restore
}
