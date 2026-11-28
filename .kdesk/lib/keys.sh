# Herdr shortcuts on Linux: keys.json is saved with macOS's Cmd; on Linux it is rewritten with Ctrl+Shift
# (lib/keys.jq) and stays a file of this machine (platform_machine_files): saves keep the Mac version.

KDESK_KEYS_PATH=".config/herdr-app/keys.json"

# Rewrites keys.json for Linux and names the shortcuts that stay on Super. Never fails the restore.
keys_for_linux() {
  local file="$HOME/$KDESK_KEYS_PATH" tmp left
  [ -f "$file" ] || return 0
  if ! command -v jq >/dev/null 2>&1; then
    ui_warn "jq is not installed: shortcuts keep Cmd (the Super key). Install jq, then run: kdesk restore"
    return 0
  fi
  tmp="$(mktemp "$file.XXXXXX")" || return 0
  if jq -f "$KDESK_ROOT/lib/keys.jq" "$file" >"$tmp" 2>/dev/null && jq -e 'type == "object"' "$tmp" >/dev/null 2>&1; then
    mv -f "$tmp" "$file"
  else
    rm -f "${tmp:?}"
    ui_warn "keys.json could not be converted: shortcuts keep Cmd (the Super key)"
    return 0
  fi
  ui_info "Shortcuts: Cmd became Ctrl+Shift (Ctrl+Alt+Shift where that was taken)."
  left="$(jq -r '[.[] | objects | keys[] | select(test("(^|-)cmd-"))] | join(", ")' "$file" 2>/dev/null)"
  [ -z "$left" ] || ui_info "These stay on Super, every other combination was taken: $left"
}

# True for a file this platform keeps as it is on disk, never saved over the saved version.
keys_machine_file() {
  local listed
  for listed in $(platform_machine_files); do
    [ "$listed" = "$1" ] && return 0
  done
  return 1
}
