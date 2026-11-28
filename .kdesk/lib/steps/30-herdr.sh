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
}

step_run() {
  if ! platform_herdr_supported; then
    ui_error "the Herdr app is not supported on this processor ($(platform_arch))"
    return 1
  fi
  remote_run_script "$(herdr_script)"
}
