# WSL with Herdr installed on Windows: the installer says this setup does not reach that Herdr, and asks before
# installing a second (Linux) Herdr inside WSL.
without() { local name; for name in "$@"; do rm -f "${STUB_BIN:?}/${name:?}"; done; }

install_answering() { # interactive run reading the answers line by line (as in test_install.sh)
  export KDESK_INTERACTIVE=1 KDESK_CHECKLIST=0   # these tests answer each step's question
  OUT="$(printf "$1" | kd install 2>&1)"
  RC=$?
  unset KDESK_INTERACTIVE
}

windows_herdr() { # a Windows user folder as WSL sees it, with Herdr's official install in it
  mkdir -p "$SANDBOX/mnt/c/Users/ana/AppData/Local/Programs/herdr-app"
  : >"$SANDBOX/mnt/c/Users/ana/AppData/Local/Programs/herdr-app/herdr-app.exe"
  export KDESK_WINDOWS_ROOT="$SANDBOX/mnt"
}

wsl() { export KDESK_PLATFORM=wsl KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt STUB_DPKG_EXIT=0; }

test_wsl_warns_about_herdr_on_windows() {
  wsl
  windows_herdr
  run kd install --dry-run
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "Herdr is installed on Windows"
  assert_contains "$OUT" "/mnt/c/Users/ana/AppData/Local/Programs/herdr-app/herdr-app.exe"
  assert_contains "$OUT" "not to the Windows one"
}

test_wsl_installs_linux_herdr_after_the_download_question() {
  wsl
  windows_herdr
  without herdr-app hc
  install_answering 'y\ny\ny\ny\ny\ny\ny\ny\ny\ny\ny\ny\n'
  assert_not_contains "$OUT" "anyway?" "no extra question on top of the download one"
  assert_contains "$OUT" "Download it and run it with"
  assert_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
  assert_contains "$OUT" "open it from WSL with: herdr-app"
}

test_wsl_no_to_the_download_skips_herdr() {
  wsl
  windows_herdr
  without herdr-app hc
  install_answering 'n\nn\nn\nn\nn\nn\nn\nn\n'
  assert_not_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
  assert_contains "$OUT" "Herdr app and core"
}

test_wsl_without_wslg_says_how_to_get_it() {
  wsl
  windows_herdr
  without herdr-app hc
  export KDESK_WSLG_DIR="$SANDBOX/no-wslg"
  unset WAYLAND_DISPLAY DISPLAY
  install_answering 'y\ny\ny\ny\ny\ny\ny\ny\ny\ny\ny\ny\n'
  assert_contains "$OUT" "wsl --update"
}

test_wsl_without_windows_herdr_says_nothing() {
  wsl
  export KDESK_WINDOWS_ROOT="$SANDBOX/no-mnt"
  run kd install --dry-run
  assert_eq "$RC" 0 "$OUT"
  assert_not_contains "$OUT" "installed on Windows"
}

test_linux_and_macos_never_look_for_windows() {
  windows_herdr
  export KDESK_PLATFORM=linux KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt
  run kd install --dry-run
  assert_not_contains "$OUT" "installed on Windows"
  export KDESK_PLATFORM=macos KDESK_ARCH=arm64
  run kd install --dry-run
  assert_not_contains "$OUT" "installed on Windows"
}

test_wsl_enter_installs_linux_herdr() {
  wsl
  windows_herdr
  without herdr-app hc
  install_answering '\n\n\n\n\n\n\n\n\n\n\n\n'
  assert_contains "$OUT" "[Y/n]" "Herdr's question says yes is the default"
  assert_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
}

test_linux_enter_still_means_no_for_herdr() {
  export KDESK_PLATFORM=linux KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt STUB_DPKG_EXIT=0
  without herdr-app hc
  install_answering '\n\n\n\n\n\n\n\n\n\n\n\n'
  assert_not_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
}
