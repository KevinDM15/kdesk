step_title() { echo "Optional extras"; }

extra_claude_installed() { command -v claude >/dev/null 2>&1; }

step_check() { extra_claude_installed && platform_docker_installed; }

# Listed one by one in the installer's checklist.
step_items() {
  extra_claude_installed || echo "Claude Code"
  platform_docker_installed || echo "Docker"
}

step_plan() {
  local plan="let you pick:"
  extra_claude_installed ||
    plan="$plan Claude Code ($(manifest_packages script claude-code | awk '{print $2}'));"
  platform_docker_installed || plan="$plan Docker ($(platform_docker_plan));"
  echo "${plan%;}"
}

step_run() {
  local choice status options=() done_any=0 failed=0
  extra_claude_installed || options[${#options[@]}]="Claude Code"
  platform_docker_installed || options[${#options[@]}]="Docker"
  if [ -n "${KDESK_CHOSEN:-}" ]; then          # picked in the installer's checklist
    UI_CHOICES=()
    for choice in "${options[@]}"; do
      case "$KDESK_CHOSEN" in *"|$choice|"*) UI_CHOICES[${#UI_CHOICES[@]}]="$choice" ;; esac
    done
  else
    ui_choose_multi "Pick the extras to install (none is fine)" "${options[@]}"
  fi
  for choice in ${UI_CHOICES[@]+"${UI_CHOICES[@]}"}; do
    case "$choice" in
      "Claude Code") remote_run_script claude-code ;;
      Docker) platform_docker_install ;;
    esac
    status=$?
    case $status in
      0) done_any=1 ;;
      2) ;;
      *) failed=1 ;;
    esac
  done
  [ $failed = 0 ] || return 1
  [ $done_any = 1 ] || return 2
}
