step_title() { echo "Verify your mods"; }

# Mod folders that belong to the user (the manifest excludes the shipped ones).
verify_mods() {
  local dir
  for dir in "$HOME"/.config/herdr-app/mods/*/; do
    [ -d "$dir" ] || continue
    dir="${dir%/}"
    manifest_allows ".config/herdr-app/mods/${dir##*/}/mod.json" && echo "$dir"
  done
}

# Verification always runs.
step_check() { return 1; }

step_plan() { echo "run herdr-app check on each of your mods ($(verify_mods | grep -c .) now)"; }

step_run() {
  local dir output checked=0 broken=""
  local cli
  cli="$(platform_herdr_cli)"
  if [ -z "$cli" ] || ! command -v "$cli" >/dev/null 2>&1 && [ ! -x "$cli" ]; then
    ui_info "herdr-app is not available: mods were not checked"
    return 2
  fi
  while IFS= read -r dir <&3; do
    checked=$((checked + 1))
    output="$("$cli" check "$(platform_mod_path "$dir")" 2>&1 </dev/null)" && continue
    broken="$broken ${dir##*/}"
    ui_error "check failed: ${dir##*/}"
    printf '%s\n' "$output" | tail -n 5
  done 3< <(verify_mods)
  if [ $checked = 0 ]; then
    ui_info "there are no mods to check"
    return 2
  fi
  [ -z "$broken" ] || return 1
  ui_info "$checked mods passed herdr-app check"
}
