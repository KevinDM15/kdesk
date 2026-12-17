# WSL: the setup runs in Herdr for Windows (installed with its official PowerShell installer when missing); WSL
# keeps a mirror of Herdr for Windows' folder for kdesk and runs the Linux commands the mods use.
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
  assert_contains "$OUT" "Herdr for Windows"
  assert_contains "$OUT" "/mnt/c/Users/ana/AppData/Local/Programs/herdr-app/herdr-app.exe"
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


test_linux_enter_still_means_no_for_herdr() {
  export KDESK_PLATFORM=linux KDESK_ARCH=x86_64 KDESK_PKG_MANAGER=apt STUB_DPKG_EXIT=0
  without herdr-app hc
  install_answering '\n\n\n\n\n\n\n\n\n\n\n\n'
  assert_not_contains "$(stub_log)" "releases.herdr.dev/app/install.sh"
}

# ---- Herdr for Windows runs the setup; WSL keeps a mirror of its folder for kdesk ----

WIN_HERDR() { echo "$SANDBOX/mnt/c/Users/ana/.config/herdr-app"; }

wsl_restored() { # machine A saved; on a WSL machine (Herdr on Windows) the clone was restored
  wsl
  windows_herdr
  new_machine
  wsl
  windows_herdr
  run kd restore
  assert_eq "$RC" 0 "restore: $OUT"
}

test_wsl_restore_puts_the_setup_in_herdr_for_windows() {
  wsl_restored
  assert_exists "$(WIN_HERDR)/settings.json"
  assert_exists "$(WIN_HERDR)/mods/my mod/main view.js"
  assert_exists "$(WIN_HERDR)/layouts/omarchy.json"
  assert_contains "$OUT" "Herdr for Windows"
  [ ! -e "$(WIN_HERDR)/shared.json" ] || fail "Herdr's own state is never copied"
}

test_wsl_restore_backs_up_the_windows_files_it_replaces() {
  wsl
  windows_herdr
  mkdir -p "$(WIN_HERDR)"
  echo '{"mine":"windows"}' >"$(WIN_HERDR)/settings.json"
  new_machine
  wsl
  windows_herdr
  kd restore >/dev/null 2>&1 || fail "restore"
  assert_contains "$(cat "$HOME"/.kdesk-backup/*/windows/.config/herdr-app/settings.json)" '"mine":"windows"'
}

test_wsl_save_takes_what_changed_in_herdr_for_windows() {
  wsl_restored
  echo '{"theme":"changed on windows"}' >"$(WIN_HERDR)/settings.json"
  rm -f "$(WIN_HERDR)/themes/nord.json"
  run kd status
  assert_contains "$OUT" "settings.json"
  assert_contains "$OUT" "nord.json"
  run kd save --yes
  assert_eq "$RC" 0 "save: $OUT"
  assert_eq "$(kgit show HEAD:.config/herdr-app/settings.json)" '{"theme":"changed on windows"}'
  assert_no_line "$(committed_files)" ".config/herdr-app/themes/nord.json" "deleted on Windows"
}

test_wsl_with_herdr_for_windows_the_herdr_step_is_done() {
  wsl
  windows_herdr
  run kd install --dry-run
  assert_contains "$OUT" "Herdr for Windows"
}

test_wsl_without_herdr_installs_herdr_for_windows() {
  wsl
  export KDESK_WINDOWS_ROOT="$SANDBOX/mnt"
  mkdir -p "$SANDBOX/mnt/c/Users/ana"
  export KDESK_WINDOWS_HOME="$SANDBOX/mnt/c/Users/ana"
  printf '#!/bin/bash\necho "powershell.exe $*" >>"$KDESK_STUB_LOG"\n' >"$STUB_BIN/powershell.exe"
  chmod +x "$STUB_BIN/powershell.exe"
  install_answering 'y\ny\ny\ny\ny\ny\ny\ny\ny\ny\ny\ny\n'
  assert_contains "$(stub_log)" "https://releases.herdr.dev/app/install.ps1"
}

test_wsl_verify_checks_the_mods_in_herdr_for_windows() {
  wsl_restored
  printf '#!/bin/bash\necho "herdr-app.exe $*" >>"$KDESK_STUB_LOG"\n' >"$STUB_BIN/herdr-app.exe"
  chmod +x "$STUB_BIN/herdr-app.exe"
  install_answering 'n\nn\nn\nn\nn\nn\nn\nn\nn\nn\n'
  assert_contains "$(stub_log)" 'herdr-app.exe check C:\Users\ana\.config\herdr-app\mods\my mod'
}

powershell_stub() {
  printf '#!/bin/bash\necho "powershell.exe $*" >>"$KDESK_STUB_LOG"\n' >"$STUB_BIN/powershell.exe"
  chmod +x "$STUB_BIN/powershell.exe"
}

no_herdr_on_windows() {
  wsl
  export KDESK_WINDOWS_ROOT="$SANDBOX/mnt" KDESK_WINDOWS_HOME="$SANDBOX/mnt/c/Users/ana"
  mkdir -p "$KDESK_WINDOWS_HOME"
  powershell_stub
}

test_wsl_enter_installs_herdr_for_windows() {
  no_herdr_on_windows
  install_answering '\n\n\n\n\n\n\n\n\n\n\n\n'
  assert_contains "$OUT" "[Y/n]"
  assert_contains "$(stub_log)" "https://releases.herdr.dev/app/install.ps1"
}

test_wsl_no_to_the_download_skips_herdr_for_windows() {
  no_herdr_on_windows
  install_answering 'n\nn\nn\nn\nn\nn\nn\nn\nn\nn\n'
  assert_not_contains "$(stub_log)" "install.ps1"
}

test_wsl_the_font_is_the_one_installed_on_windows() {
  wsl
  windows_herdr
  run kd install --dry-run
  assert_contains "$OUT" "install.ps1" "without the Windows font, the plan points at the Windows installer"
  mkdir -p "$SANDBOX/mnt/c/Users/ana/AppData/Local/Microsoft/Windows/Fonts"
  : >"$SANDBOX/mnt/c/Users/ana/AppData/Local/Microsoft/Windows/Fonts/CaskaydiaMonoNerdFont-Regular.ttf"
  run kd install --dry-run
  assert_contains "$OUT" "Caskaydia Mono Nerd Font"
  assert_contains "$OUT" "already done: on Windows"
}

test_wsl_update_removes_the_file_from_herdr_for_windows_too() {
  local root="$SANDBOX/mnt/c/Users/ana/.config/herdr-app/mods/x"
  export KDESK_WINDOWS_ROOT="$SANDBOX/mnt"
  mkdir -p "$root"; echo "old" >"$root/main.js"
  run bash -c '
    KDESK_GIT_DIR="$HOME/.kdesk.git"
    for lib in ui tmp manifest platform repo backup keys; do . "$HOME/.kdesk/lib/$lib.sh"; done
    . "$HOME/.kdesk/lib/platform/wsl.sh"
    platform_herdr_home() { echo "$KDESK_WINDOWS_ROOT/c/Users/ana/.config/herdr-app"; }
    platform_after_delete .config/herdr-app/mods/x/main.js && platform_after_delete .config/nvim/init.lua
  '
  assert_eq "$RC" 0 "$OUT"
  assert_missing "$root/main.js"
  assert_eq "$(cat "$HOME"/.kdesk-backup/*/windows/.config/herdr-app/mods/x/main.js)" "old"
}
