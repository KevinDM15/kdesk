step_title() { echo "Command line tools"; }

# Formulas whose command is not available and that brew does not list.
tools_missing() {
  local name binary
  while read -r name binary; do
    command -v "$binary" >/dev/null 2>&1 && continue
    command -v brew >/dev/null 2>&1 &&
      HOMEBREW_NO_AUTO_UPDATE=1 brew list --formula "$name" >/dev/null 2>&1 </dev/null && continue
    echo "$name"
  done < <(manifest_packages tool)
}

step_check() { [ -z "$(tools_missing)" ]; }

step_plan() { echo "brew install $(tools_missing | tr '\n' ' ')"; }

step_run() {
  local name broken="" missing
  brew_require || return 1
  missing="$(tools_missing | tr '\n' ' ')"
  ui_confirm "Install with Homebrew: $missing?" || return 2
  # One at a time, so a broken formula does not hold back the others.
  for name in $(tools_missing); do
    brew install "$name" || broken="$broken $name"
  done
  [ -z "$broken" ] && return 0
  ui_error "could not install:$broken"
  return 1
}
