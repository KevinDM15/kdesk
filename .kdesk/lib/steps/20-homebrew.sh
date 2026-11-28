step_title() { echo "Homebrew"; }

step_check() { command -v brew >/dev/null 2>&1; }

step_plan() {
  echo "run the remote script $(manifest_packages script homebrew | awk '{print $2}') (asks first)"
}

step_run() {
  remote_run_script homebrew || return $?
  platform_load_path
  brew_require || return 1
  ui_info "Add it to your shell profile: eval \"\$($(command -v brew) shellenv)\""
}
