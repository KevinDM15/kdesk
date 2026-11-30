# Remote install scripts: shown with their URL and run only after a yes.

# remote_run_script <name in manifest/packages>: 0 ran, 1 failed, 2 declined.
remote_run_script() {
  local interpreter url
  read -r interpreter url <<<"$(manifest_packages script "$1")"
  if [ -z "$url" ]; then
    ui_error "no install script named $1 in manifest/packages"
    return 1
  fi
  ui_info "Remote install script: $url"
  ui_confirm "Download it and run it with $interpreter?" "${2:-no}" || return 2
  tmp_init || return 1
  # Downloading first means a cut connection never runs half a script.
  curl -fsSL "$url" -o "$KDESK_TMP/$1.sh" || {
    ui_error "download failed: $url"
    return 1
  }
  "$interpreter" "$KDESK_TMP/$1.sh"
}
