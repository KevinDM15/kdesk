# Platform adapter: Linux inside WSL. Herdr does not document WSL, so it is
# experimental; everything not listed here behaves like Linux.

. "$KDESK_ROOT/lib/platform/linux.sh"

platform_label() { echo "Linux inside WSL (experimental)"; }

# Herdr installed on Windows: where its official installer puts it (%LOCALAPPDATA%\Programs\herdr-app), seen from
# WSL under /mnt, or herdr-app.exe on the PATH WSL takes from Windows. This setup never reaches that Herdr.
platform_herdr_elsewhere() {
  local exe
  for exe in "${KDESK_WINDOWS_ROOT:-/mnt}"/*/Users/*/AppData/Local/Programs/herdr-app/herdr-app.exe; do
    if [ -f "$exe" ]; then
      echo "$exe"
      return 0
    fi
  done
  [ -z "${KDESK_WINDOWS_ROOT:-}" ] || return 0     # tests point at a fake Windows: the PATH is not looked at
  command -v herdr-app.exe 2>/dev/null || true
}

# ---- Herdr for Windows runs the setup; WSL runs the Linux commands its mods use ----
# kdesk works on ~/.config/herdr-app here as a mirror of Herdr for Windows' folder (%USERPROFILE%\.config\herdr-app):
# restore copies the mirror there (backing up what it replaces), and status, diff and save first bring Herdr for
# Windows' files back into the mirror. Only the tracked .config/herdr-app paths travel, never Herdr's own state.

wsl_root() { echo "${KDESK_WINDOWS_ROOT:-/mnt}"; }

# The Windows user's folder as WSL sees it (/mnt/c/Users/<you>).
wsl_windows_home() {
  local exe w
  if [ -n "${KDESK_WINDOWS_HOME:-}" ]; then echo "$KDESK_WINDOWS_HOME"; return 0; fi
  exe="$(platform_herdr_elsewhere)"
  case "$exe" in
    */AppData/Local/Programs/herdr-app/herdr-app.exe) echo "${exe%/AppData/Local/Programs/herdr-app/herdr-app.exe}"; return 0 ;;
  esac
  [ -z "${KDESK_WINDOWS_ROOT:-}" ] || return 1
  w="$(cmd.exe /c 'echo %USERPROFILE%' 2>/dev/null | tr -d '\r')"
  [ -n "$w" ] && wslpath -u "$w" 2>/dev/null
}

# /mnt/c/Users/x/f -> C:\Users\x\f, for programs on Windows.
wsl_win_path() {
  local p="${1#"$(wsl_root)"/}" drive rest
  drive="${p%%/*}"
  rest="${p#*/}"
  printf '%s:\\%s' "$(printf '%s' "$drive" | tr '[:lower:]' '[:upper:]')" "$(printf '%s' "$rest" | tr '/' '\\')"
}

platform_herdr_home() { local h; h="$(wsl_windows_home)" && echo "$h/.config/herdr-app"; }

# The tracked parts of .config/herdr-app ("/mods", "/keys.json", ...).
wsl_roots() {
  local entry
  for entry in "${MANIFEST_TRACKED[@]}"; do
    case "$entry" in .config/herdr-app | .config/herdr-app/*) echo "${entry#.config/herdr-app}" ;; esac
  done
}

# Herdr for Windows' files into the mirror: changed ones copied, ones gone from Windows removed. Only once a restore
# has put the setup there (before that the mirror is the only copy).
platform_before_read() {
  local win mir root f rel
  [ -f "$KDESK_GIT_DIR/kdesk-windows-synced" ] || return 0
  win="$(platform_herdr_home)" && [ -d "$win" ] || return 0
  mir="$HOME/.config/herdr-app"
  while IFS= read -r root; do
    if [ -e "$win$root" ]; then
      while IFS= read -r -d '' f; do
        rel="${f#"$win"}"
        manifest_allows ".config/herdr-app$rel" || continue
        cmp -s "$f" "$mir$rel" && continue
        mkdir -p "$(dirname "$mir$rel")" && cp -p "$f" "$mir$rel"
      done < <(find "$win$root" -type f -print0)
    fi
    if [ -e "$mir$root" ]; then
      while IFS= read -r -d '' f; do
        rel="${f#"$mir"}"
        manifest_allows ".config/herdr-app$rel" || continue
        [ -e "$win$rel" ] || rm -f "$f"
      done < <(find "$mir$root" \( -type f -o -type l \) -print0)
    fi
  done < <(wsl_roots)
}

# The mirror into Herdr for Windows' folder: what differs is copied (links as the files they point to), and a Windows
# file it replaces is backed up first under ~/.kdesk-backup/<time>/windows/.
wsl_push_to_windows() {
  local win mir root f rel copied=0
  win="$(platform_herdr_home)" || { ui_warn "could not find your Windows user folder: the setup stays in WSL"; return 0; }
  mir="$HOME/.config/herdr-app"
  while IFS= read -r root; do
    [ -e "$mir$root" ] || continue
    while IFS= read -r -d '' f; do
      rel="${f#"$mir"}"
      manifest_allows ".config/herdr-app$rel" || continue
      [ -e "$win$rel" ] && cmp -s "$f" "$win$rel" && continue
      if [ -e "$win$rel" ]; then
        backup_init || return 1
        mkdir -p "$(dirname "$KDESK_BACKUP_DIR/windows/.config/herdr-app$rel")" &&
          cp -p "$win$rel" "$KDESK_BACKUP_DIR/windows/.config/herdr-app$rel" || return 1
      fi
      mkdir -p "$(dirname "$win$rel")" && cp -pL "$f" "$win$rel" || return 1
      copied=$((copied + 1))
    done < <(find "$mir$root" \( -type f -o -type l \) -print0)
  done < <(wsl_roots)
  : >"$KDESK_GIT_DIR/kdesk-windows-synced"
  ui_info "Your setup is in Herdr for Windows ($(wsl_win_path "$win")): $copied files copied."
}

platform_after_restore() { keys_for_linux && wsl_push_to_windows; }

# A file `kdesk update` removed: its copy in Herdr for Windows goes too (backed up), or the next read brings it back.
platform_after_delete() {
  local win rel="${1#.config/herdr-app}"
  [ "$rel" != "$1" ] || return 0
  win="$(platform_herdr_home)" && [ -f "$win$rel" ] || return 0
  backup_init && mkdir -p "$(dirname "$KDESK_BACKUP_DIR/windows/$1")" && mv "$win$rel" "$KDESK_BACKUP_DIR/windows/$1"
}

platform_herdr_installed() {
  local exe
  exe="$(platform_herdr_elsewhere)"
  [ -n "$exe" ] || return 1
  STEP_NOTE="Herdr for Windows ($exe)"
}

platform_herdr_plan() {
  echo "install Herdr for Windows with its official installer, $(manifest_packages script herdr-app-windows | awk '{print $2}') (asks first)"
}

# Herdr for Windows' own installer (no admin needed), the way its page says to run it. Enter means yes: this setup
# needs it. It still shows the URL and asks.
platform_herdr_install() {
  local url
  url="$(manifest_packages script herdr-app-windows | awk '{print $2}')"
  ui_info "Your setup runs in Herdr for Windows; WSL runs the Linux commands its mods use."
  ui_info "Remote install script: $url"
  ui_confirm "Download it and run it with PowerShell?" yes || return 2
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm '$url' | iex" || return 1
  ui_info "Herdr for Windows is installed: open it from the Start menu."
}

platform_herdr_cli() {
  if command -v herdr-app.exe >/dev/null 2>&1; then echo herdr-app.exe; else platform_herdr_elsewhere; fi
}

# A mod's folder in Herdr for Windows, as Windows writes it (what herdr-app.exe check takes).
platform_mod_path() { wsl_win_path "$(platform_herdr_home)/mods/${1##*/}"; }

# The font is drawn by Herdr for Windows, so it belongs to Windows: install.ps1 puts it in the Windows user's fonts.
wsl_windows_font() {
  local h
  h="$(wsl_windows_home)" || return 1
  [ -f "$h/AppData/Local/Microsoft/Windows/Fonts/CaskaydiaMonoNerdFont-Regular.ttf" ] ||
    [ -f "$(wsl_root)/c/Windows/Fonts/CaskaydiaMonoNerdFont-Regular.ttf" ]
}
platform_font_installed() { wsl_windows_font && STEP_NOTE="on Windows"; }
platform_font_plan() { echo "install it on Windows with kdesk's install.ps1 (Herdr for Windows draws it)"; }
platform_font_install() {
  ui_info "The font goes on Windows: run kdesk's install.ps1 in PowerShell (it installs it for your user)."
  return 2
}

platform_docker_plan() { echo "ask you to enable Docker Desktop's WSL integration on Windows"; }

platform_docker_install() {
  ui_info "On WSL, install Docker Desktop on Windows and enable its WSL integration."
  return 2
}
