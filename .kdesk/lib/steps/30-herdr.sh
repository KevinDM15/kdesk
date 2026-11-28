step_title() { echo "Herdr app and core"; }

herdr_app_present() { command -v herdr-app >/dev/null 2>&1; }

herdr_core_present() {
  command -v hc >/dev/null 2>&1 || command -v herdr-core >/dev/null 2>&1
}

# The app installer also installs the core when it is missing.
herdr_script() {
  if herdr_app_present; then echo herdr-core; else echo herdr-app; fi
}

step_check() { herdr_app_present && herdr_core_present; }

step_plan() {
  if ! platform_herdr_supported; then
    echo "stop: the Herdr app is not supported on this processor ($(platform_arch))"
    return
  fi
  echo "run the remote script $(manifest_packages script "$(herdr_script)" | awk '{print $2}') (asks first)"
  [ -z "$(platform_herdr_elsewhere)" ] || echo "  (Herdr is on Windows too: asks before installing a second one inside WSL)"
}

step_run() {
  if ! platform_herdr_supported; then
    ui_error "the Herdr app is not supported on this processor ($(platform_arch))"
    return 1
  fi
  if [ -n "$(platform_herdr_elsewhere)" ]; then
    ui_info "This installs Herdr for Linux inside WSL. The Herdr on Windows stays as it is and does not get this setup."
    ui_confirm "Install Herdr for Linux inside WSL anyway?" || return 2
  fi
  remote_run_script "$(herdr_script)"
}
