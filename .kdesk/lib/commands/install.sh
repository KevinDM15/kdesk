# Runs the pipeline in lib/steps/. Each step file defines:
#   step_title  name shown to the user
#   step_check  succeeds when there is nothing to do (changes nothing)
#   step_plan   one line saying what step_run would do (changes nothing)
#   step_run    0 done, 2 skipped by choice, anything else failed

install_summary_line() {
  local label="$1"
  shift
  [ $# -gt 0 ] || return 0
  ui_info "$label:"
  printf '  - %s\n' "$@"
}

cmd_install() {
  local arg dry_run=0 file title total number=0 stopped=0 status steps elsewhere
  local finished=() skipped=() failed=() pending=()
  for arg in "$@"; do
    case "$arg" in
      --dry-run) dry_run=1 ;;
      *)
        ui_error "unknown option $arg (usage: kdesk install [--dry-run])"
        exit 2
        ;;
    esac
  done
  platform_load_path
  steps=("$KDESK_ROOT"/lib/steps/[0-9]*.sh)
  total=${#steps[@]}
  ui_title "kdesk installer on $(platform_label)"
  [ $dry_run = 1 ] && ui_info "Dry run: nothing will be changed."
  elsewhere="$(platform_herdr_elsewhere)"
  if [ -n "$elsewhere" ]; then
    ui_warn "Herdr is installed on Windows: $elsewhere"
    ui_warn "This setup goes to a Herdr inside WSL, not to the Windows one: Windows' Herdr keeps its own settings, and these mods use Linux commands."
  fi

  for file in "${steps[@]}"; do
    number=$((number + 1))
    unset -f step_title step_check step_plan step_run
    STEP_NOTE=""
    . "$file" || return 1
    title="$(step_title)"
    if [ $stopped = 1 ]; then
      pending[${#pending[@]}]="$title"
      continue
    fi
    ui_title "[$number/$total] $title"
    if step_check; then
      ui_info "already done${STEP_NOTE:+: $STEP_NOTE}"
      skipped[${#skipped[@]}]="$title (already done)"
      continue
    fi
    if [ $dry_run = 1 ]; then
      ui_info "would: $(step_plan)"
      continue
    fi
    step_run
    status=$?
    case $status in
      0) finished[${#finished[@]}]="$title" ;;
      2) skipped[${#skipped[@]}]="$title" ;;
      *)
        ui_error "step failed: $title"
        failed[${#failed[@]}]="$title"
        ui_confirm "Continue with the next step?" || stopped=1
        ;;
    esac
    platform_load_path
  done

  [ $dry_run = 1 ] && return 0
  ui_title "Summary"
  install_summary_line "Done" ${finished[@]+"${finished[@]}"}
  install_summary_line "Skipped" ${skipped[@]+"${skipped[@]}"}
  install_summary_line "Failed" ${failed[@]+"${failed[@]}"}
  install_summary_line "Not run" ${pending[@]+"${pending[@]}"}
  [ ${#failed[@]} -eq 0 ]
}
