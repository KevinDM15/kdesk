# All user interaction: gum when there is a terminal, plain text otherwise.

ui_interactive() {
  [ "${KDESK_INTERACTIVE:-0}" = 1 ] || { [ -t 0 ] && [ -t 1 ]; }
}

ui_use_gum() {
  [ "${KDESK_UI:-auto}" != plain ] && [ -t 0 ] && [ -t 1 ] && command -v gum >/dev/null 2>&1
}

ui_title() {
  if ui_use_gum; then
    gum style --bold --foreground 212 "$1"
  else
    printf '\n== %s\n' "$1"
  fi
}

ui_info() { printf '%s\n' "$*"; }
ui_warn() { printf 'warning: %s\n' "$*" >&2; }
ui_error() { printf 'error: %s\n' "$*" >&2; }

# ui_confirm <question>: succeeds only on an explicit yes. No terminal means no.
# ui_confirm <question> [yes]: asks; "yes" makes Enter mean yes ([Y/n]). Without a terminal the answer is no.
ui_confirm() {
  local answer default="${2:-no}"
  if ! ui_interactive; then
    ui_info "$1 -> no (not an interactive terminal)"
    return 1
  fi
  if ui_use_gum; then
    gum confirm --default="$([ "$default" = yes ] && echo true || echo false)" "$1"
    return
  fi
  if [ "$default" = yes ]; then printf '%s [Y/n] ' "$1"; else printf '%s [y/N] ' "$1"; fi
  read -r answer || return 1
  case "$answer" in
    y | Y | yes | YES) return 0 ;;
    "") [ "$default" = yes ] ;;
    *) return 1 ;;
  esac
}

# ui_choose_multi <header> <item>...: stores the picked items in UI_CHOICES.
ui_choose_multi() {
  local header="$1" item picked
  shift
  UI_CHOICES=()
  if ui_use_gum; then
    picked="$(gum choose --no-limit --header "$header" "$@")" || return 0
    while IFS= read -r item; do
      [ -n "$item" ] && UI_CHOICES[${#UI_CHOICES[@]}]="$item"
    done <<<"$picked"
    return 0
  fi
  ui_info "$header"
  for item in "$@"; do
    ui_confirm "  Install $item?" && UI_CHOICES[${#UI_CHOICES[@]}]="$item"
  done
  return 0
}

# ui_no_arguments <command> "$@": usage error when a command got any argument.
ui_no_arguments() {
  local command_name="$1"
  shift
  [ $# -eq 0 ] && return 0
  ui_error "kdesk $command_name takes no arguments (got: $*)"
  exit 2
}
