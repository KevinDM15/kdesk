# Herdr panel notes: the omarchy-notes.* keys of shared.json are copied to a
# folder on this computer, never into the repository (it can be public), so a
# reset Herdr can get them back. Their values are private and are never printed.

KDESK_SHARED_PATH=".config/herdr-app/shared.json"
KDESK_NOTES_PATH=".local/share/kdesk/notes.json"
KDESK_NOTES_FILTER='with_entries(select(.key | startswith("omarchy-notes.")))'

# Set while the saved notes have not been merged into this machine's
# shared.json: exporting then would replace them with whatever Herdr wrote.
notes_pending() { [ -f "$KDESK_GIT_DIR/kdesk-notes-pending" ]; }

# True for a non-empty file holding a JSON object.
notes_valid() { [ -s "$1" ] && jq -e 'type == "object"' "$1" >/dev/null 2>&1; }

notes_in_shared() {
  [ -f "$HOME/$KDESK_SHARED_PATH" ] && command -v jq >/dev/null 2>&1 &&
    jq -e "$KDESK_NOTES_FILTER | length > 0" "$HOME/$KDESK_SHARED_PATH" >/dev/null 2>&1
}

# Writes the notes as stable, sorted JSON, readable by you only. An existing export is kept when there
# is nothing to export, so a new or reset Herdr cannot blank the backup.
notes_export() {
  local shared="$HOME/$KDESK_SHARED_PATH" target="$HOME/$KDESK_NOTES_PATH" tmp
  [ -f "$shared" ] || return 0
  if notes_pending; then
    ui_warn "the saved notes are not merged yet, so they were not exported. Quit Herdr and run: kdesk restore"
    return 0
  fi
  if ! command -v jq >/dev/null 2>&1; then
    ui_warn "jq is not installed: notes were not exported"
    return 0
  fi
  if ! notes_valid "$shared"; then
    ui_warn "$KDESK_SHARED_PATH is not valid JSON: notes were not exported"
    return 0
  fi
  notes_in_shared || return 0
  mkdir -p "$(dirname "$target")" || return 1
  tmp="$(mktemp "$target.XXXXXX")" || return 1
  if jq -S "$KDESK_NOTES_FILTER" "$shared" >"$tmp" 2>/dev/null; then
    chmod 600 "$tmp"
    mv -f "$tmp" "$target"
  else
    rm -f "${tmp:?}"
    return 1
  fi
}

# Puts the exported note keys back into shared.json, leaving other keys alone.
notes_merge() {
  if [ ! -f "$HOME/$KDESK_NOTES_PATH" ]; then
    notes_merged
    return 0
  fi
  : >"$KDESK_GIT_DIR/kdesk-notes-pending" || return 1
  notes_apply || return 1
}

notes_merged() { rm -f "${KDESK_GIT_DIR:?}/kdesk-notes-pending"; }

notes_apply() {
  local notes="$HOME/$KDESK_NOTES_PATH" shared="$HOME/$KDESK_SHARED_PATH" tmp
  local merge=". + (\$notes[0] | $KDESK_NOTES_FILTER)"
  if ! command -v jq >/dev/null 2>&1; then
    ui_warn "jq is not installed: notes were not merged (install jq, then run: kdesk restore)"
    return 0
  fi
  if ! notes_valid "$notes"; then
    ui_warn "$KDESK_NOTES_PATH is not valid JSON: notes were not merged"
    return 0
  fi
  if [ -e "$shared" ] && ! notes_valid "$shared"; then
    ui_warn "$KDESK_SHARED_PATH is empty or not valid JSON: notes were not merged; it was left unchanged"
    return 0
  fi
  if [ -f "$shared" ] &&
    jq -e --slurpfile notes "$notes" ". == ($merge)" "$shared" >/dev/null 2>&1; then
    notes_merged
    return
  fi
  if platform_herdr_running; then
    ui_warn "Herdr is running: notes were not merged. Quit Herdr, then run: kdesk restore"
    return 0
  fi
  mkdir -p "$(dirname "$shared")" || return 1
  tmp="$(mktemp "$shared.XXXXXX")" || return 1
  if [ -f "$shared" ]; then
    backup_copy "$KDESK_SHARED_PATH" && cp -p "$shared" "$tmp" &&
      jq --slurpfile notes "$notes" "$merge" "$shared" >"$tmp" 2>/dev/null
  else
    jq -n --slurpfile notes "$notes" "{} | $merge" >"$tmp" 2>/dev/null
  fi && notes_valid "$tmp" || {
    rm -f "${tmp:?}"
    ui_warn "notes could not be merged into $KDESK_SHARED_PATH; it was left unchanged"
    return 1
  }
  mv -f "$tmp" "$shared" && notes_merged && ui_info "Notes merged into $KDESK_SHARED_PATH"
}
