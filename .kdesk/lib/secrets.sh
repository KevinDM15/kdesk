# The secret guard: inspects staged content and commits about to be pushed. It
# reports file and line, never the value found.
#
# Every blob is copied into a scratch folder under a number and sorted into
# text/ or binary/. Binary files (UTF-16 included) also get a copy without NUL
# bytes in stripped/.

SECRETS_DIR=""
SECRETS_TEXT=""

secrets_any() { return 0; }

secrets_has_digit() {
  case "$1" in
    *[0-9]*) return 0 ;;
    *) return 1 ;;
  esac
}

# Known token shapes, checked in content, file names and commit messages.
# secrets_shapes <callback>: callback <label> <filter> <pattern>
secrets_shapes() {
  local each="$1" w='A-Za-z0-9_-' b='(^|[^A-Za-z0-9_])'
  "$each" "OpenAI or Anthropic key" secrets_has_digit "(^|[^$w])sk-[$w]{20,}" &&
    "$each" "GitHub token" secrets_any "gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}" &&
    "$each" "Google API key" secrets_any "(^|[^A-Za-z0-9_+/-])AIza[0-9A-Za-z_-]{35}" &&
    "$each" "Slack token" secrets_has_digit "xox[abeoprs]-[A-Za-z0-9-]{10,}" &&
    "$each" "Slack webhook" secrets_any \
      "hooks\.slack\.com/(services|workflows|triggers)/[A-Za-z0-9_/+-]{20,}" &&
    "$each" "AWS access key" secrets_any \
      "(^|[^A-Za-z0-9+/])(AKIA|ASIA)[0-9A-Z]{16}([^A-Za-z0-9+/]|$)" &&
    "$each" "JSON web token" secrets_any "eyJ[$w]{8,}\.eyJ[$w]{8,}\.[$w]{8,}" &&
    "$each" "private key" secrets_any "-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----" &&
    "$each" "Groq key" secrets_has_digit "${b}gsk_[A-Za-z0-9]{20,}" &&
    "$each" "Hugging Face token" secrets_any "${b}hf_[A-Za-z0-9]{30,}" &&
    "$each" "npm token" secrets_has_digit "${b}npm_[A-Za-z0-9]{20,}" &&
    "$each" "GitLab token" secrets_has_digit "glpat-[$w]{16,}" &&
    "$each" "Stripe key" secrets_has_digit "${b}(sk|rk)_(live|test)_[A-Za-z0-9]{10,}"
}

secrets_mask_shape() {
  while [[ "$SECRETS_TEXT" =~ $3 ]] && "$2" "${BASH_REMATCH[0]}"; do
    SECRETS_TEXT="${SECRETS_TEXT//"${BASH_REMATCH[0]}"/***}"
  done
}

# secrets_mask <text>: prints it with anything shaped like a token replaced.
secrets_mask() {
  SECRETS_TEXT="$1"
  secrets_shapes secrets_mask_shape
  printf '%s\n' "$SECRETS_TEXT"
}

# secrets_rule <label> <filter> <pattern> [grep flags]: searches the folders in
# SECRETS_SEARCH and records "line, label, path, copy" for accepted matches.
secrets_rule() {
  local label="$1" filter="$2" pattern="$3" flags="${4:-}" name line match status path
  LC_ALL=C git -C "$SECRETS_DIR" grep --no-index --no-color -a -n -o -z $flags \
    -E -e "$pattern" -- "${SECRETS_SEARCH[@]}" >"$KDESK_TMP/hits"
  status=$?
  # 1 means no match; anything above means the scan itself failed.
  [ $status -le 1 ] || return 1
  while IFS= read -r -d '' name && IFS= read -r -d '' line && IFS= read -r match; do
    path="${SECRETS_PATHS[${name##*/}]}"
    "$filter" "$match" "$path" || continue
    printf '%s\t%s\t%s\t%s\n' "$line" "$label" "$path" "$name" >>"$KDESK_TMP/found"
  done <"$KDESK_TMP/hits"
}

# True when a value is clearly a reference or a name rather than a secret.
secrets_is_reference() {
  local value="$1" dotted='^[a-z0-9_-]+(\.[a-z0-9_-]+)+$'
  case "$value" in
    '$'* | '<'* | '{'* | '%'* | '('* | '['* | *'${'* | *'{{'* | *%[sdw@]*) return 0 ;;
  esac
  [[ "$value" =~ $dotted ]] && return 0
  # ENVIRONMENT_VARIABLE_NAME
  case "$value" in
    *[!A-Z0-9_]*) ;;
    *_*) return 0 ;;
  esac
  case "$value" in
    *[Yy][Oo][Uu][Rr][-_]* | *[Cc][Hh][Aa][Nn][Gg][Ee][Mm][Ee]*) return 0 ;;
    *[!x*.]*) return 1 ;;
    *) return 0 ;;
  esac
}

secrets_url_password() {
  local value="${1%@}"
  value="${value#*://}"
  ! secrets_is_reference "${value#*:}"
}

secrets_header_value() {
  local value="${1##*[[:space:]]}"
  secrets_is_reference "$value" && return 1
  [ ${#value} -ge 16 ] || secrets_has_digit "$value"
}

secrets_bearer_value() {
  local value="${1##*[[:space:]]}"
  secrets_has_digit "$value" && ! secrets_is_reference "$value"
}

# Credentials that are recognised by their surroundings.
secrets_context_rules() {
  local url='[a-zA-Z][a-zA-Z0-9+.-]*://[^/[:space:]:@"'\''<>]*:[^/[:space:]@"'\''<>]+@'
  local header='authorization["'\'']?\]?[[:space:]]*[:=][[:space:]]*["'\''`]?(bearer|basic|token|apikey)[[:space:]]+[A-Za-z0-9._~+/=-]{8,}'
  secrets_rule "password in a URL" secrets_url_password "$url" &&
    secrets_rule "authorization header" secrets_header_value "$header" -i &&
    secrets_rule "bearer token" secrets_bearer_value \
      "(^|[^A-Za-z])bearer[[:space:]]+[A-Za-z0-9._~+/=-]{16,}" -i
}

secrets_content_shape() { secrets_rule "$1" "$2" "$3"; }

# secrets_assignments <prose 0|1> <copy>...
secrets_assignments() {
  local prose="$1" name line label
  shift
  [ $# -gt 0 ] || return 0
  # /dev/null first, so awk never waits for input.
  printf '%s\0' "$@" |
    (cd "$SECRETS_DIR" && LC_ALL=C xargs -0 awk -v prose="$prose" \
      -f "$KDESK_ROOT/lib/secrets.awk" /dev/null) >"$KDESK_TMP/assigned" || return 1
  while IFS=$'\t' read -r name line label; do
    printf '%s\t%s\t%s\t%s\n' "$line" "$label" "${SECRETS_PATHS[${name##*/}]}" "$name" >>"$KDESK_TMP/found"
  done <"$KDESK_TMP/assigned"
}

secrets_real_email() {
  case "$1" in
    git@* | *.png | *.jpg | *.jpeg | *.svg | *.webp | *.gif) return 1 ;;
    *) return 0 ;;
  esac
}

# Writes every listed blob to all/<number> through a throwaway index, which
# takes two git processes however many files there are.
secrets_write_blobs() (
  export GIT_INDEX_FILE="$SECRETS_DIR/index"
  repo_git update-index --index-info <"$KDESK_TMP/index-info" &&
    repo_git checkout-index -a --prefix="$SECRETS_DIR/all/" </dev/null
)

# Fills the scratch folder from records of "<sha> <path>" (NUL-terminated).
# The sha "@messages" stands for the commit messages file.
secrets_materialize() {
  local record sha path number=0 blocked=0 masked name is_text=() text=() binary=()
  SECRETS_DIR="$(mktemp -d "$KDESK_TMP/scan.XXXXXX")" || return 2
  mkdir "$SECRETS_DIR/all" "$SECRETS_DIR/text" "$SECRETS_DIR/binary" "$SECRETS_DIR/stripped" || return 2
  SECRETS_PATHS=()
  : >"$KDESK_TMP/index-info"
  while IFS= read -r -d '' record; do
    sha="${record%% *}"
    path="${record#* }"
    number=$((number + 1))
    SECRETS_PATHS[$number]="$path"
    if [ "$sha" = @messages ]; then
      cp "$KDESK_TMP/messages" "$SECRETS_DIR/all/$number" || return 2
      continue
    fi
    # No subshell here: this runs once per file.
    SECRETS_TEXT="$path"
    secrets_shapes secrets_mask_shape
    masked="$SECRETS_TEXT"
    if [ "$masked" != "$path" ]; then
      ui_error "blocked: possible token in a file name: $masked"
      blocked=1
      SECRETS_PATHS[$number]="$masked"
    fi
    if manifest_forbidden_name "$path"; then
      ui_error "blocked: file name looks like a secret: $masked"
      blocked=1
    fi
    printf '100644 %s\t%s\n' "$sha" "$number" >>"$KDESK_TMP/index-info"
  done <"$1"
  [ $number -gt 0 ] || return $blocked
  secrets_write_blobs || return 2

  git -C "$SECRETS_DIR/all" grep --no-index --no-color -I -l -z -e '' -- . >"$KDESK_TMP/textlist"
  [ $? -le 1 ] || return 2
  while IFS= read -r -d '' name; do is_text[$name]=1; done <"$KDESK_TMP/textlist"
  while [ $number -gt 0 ]; do
    if [ -n "${is_text[$number]:-}" ] || [ ! -s "$SECRETS_DIR/all/$number" ]; then
      text[${#text[@]}]="$number"
    else
      binary[${#binary[@]}]="$number"
    fi
    number=$((number - 1))
  done
  if [ ${#text[@]} -gt 0 ]; then
    (cd "$SECRETS_DIR/all" && mv "${text[@]}" ../text/) || return 2
  fi
  for name in ${binary[@]+"${binary[@]}"}; do
    mv "$SECRETS_DIR/all/$name" "$SECRETS_DIR/binary/$name" || return 2
    # Dropping NULs and the byte order mark turns UTF-16 text into plain text.
    LC_ALL=C tr -d '\000\376\377' <"$SECRETS_DIR/binary/$name" >"$SECRETS_DIR/stripped/$name" || return 2
  done
  return $blocked
}

secrets_run_rules() {
  local copy path plain=() prose=()
  SECRETS_SEARCH=(text binary stripped)
  secrets_shapes secrets_content_shape || return 1
  SECRETS_SEARCH=(text stripped)
  secrets_context_rules || return 1
  while IFS= read -r copy; do
    path="${SECRETS_PATHS[${copy##*/}]}"
    if [ "$path" = "$KDESK_NOTES_PATH" ]; then
      prose[${#prose[@]}]="$copy"
    else
      plain[${#plain[@]}]="$copy"
    fi
  done < <(cd "$SECRETS_DIR" && find text stripped -type f)
  secrets_assignments 0 ${plain[@]+"${plain[@]}"} &&
    secrets_assignments 1 ${prose[@]+"${prose[@]}"}
}

# Short fingerprint of a line, used by manifest/secrets-allow.
secrets_line_id() {
  LC_ALL=C sed -n "${2}p" "$SECRETS_DIR/$1" | git hash-object --stdin | cut -c1-12
}

secrets_allowed() {
  grep -qxF -- "$1 $2" "$KDESK_MANIFEST/secrets-allow" 2>/dev/null
}

secrets_warn_emails() {
  local line label path copy
  : >"$KDESK_TMP/found"
  SECRETS_SEARCH=(text)
  secrets_rule "email" secrets_real_email \
    "[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}" || return 1
  LC_ALL=C sort -u "$KDESK_TMP/found" >"$KDESK_TMP/emails"
  while IFS=$'\t' read -r line label path copy; do
    ui_warn "$label address in $path:$line"
  done <"$KDESK_TMP/emails"
}

# secrets_scan_records <records file>: fails when anything looks like a secret.
secrets_scan_records() {
  local line label path copy id previous="" blocked=0
  secrets_materialize "$1"
  case $? in
    0) ;;
    1) blocked=1 ;;
    *)
      ui_error "blocked: the secret scan could not run"
      return 1
      ;;
  esac
  [ ${#SECRETS_PATHS[@]} -gt 0 ] || return $blocked
  : >"$KDESK_TMP/found"
  secrets_run_rules || {
    ui_error "blocked: the secret scan could not run"
    return 1
  }
  LC_ALL=C sort "$KDESK_TMP/found" >"$KDESK_TMP/findings"
  while IFS=$'\t' read -r line label path copy; do
    [ "$line:$label:$path" = "$previous" ] && continue
    previous="$line:$label:$path"
    id="$(secrets_line_id "$copy" "$line")"
    secrets_allowed "$id" "$path" && continue
    ui_error "blocked: possible $label in $path:$line [allow: $id]"
    blocked=1
  done <"$KDESK_TMP/findings"
  secrets_warn_emails || return 1
  return $blocked
}

# Turns `git diff --raw -z` output into NUL-terminated "<sha> <path>" records.
secrets_raw_records() {
  local meta path mode sha
  while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
    read -r _ mode _ sha _ <<<"$meta"
    [ "$mode" = 160000 ] && continue
    printf '%s %s\0' "$sha" "$path"
  done
}

secrets_scan_staged() {
  tmp_init || return 1
  repo_git diff --cached --raw -z --no-renames --no-abbrev --diff-filter=AMT >"$KDESK_TMP/raw" || return 1
  secrets_raw_records <"$KDESK_TMP/raw" >"$KDESK_TMP/records"
  secrets_scan_records "$KDESK_TMP/records"
}

# secrets_scan_commits <rev-list arguments>: every file version each commit adds,
# whether it is allowed at all, and the commit messages.
secrets_scan_commits() {
  local record path blocked=0
  tmp_init || return 1
  repo_git rev-list "$@" >"$KDESK_TMP/commits" </dev/null || return 1
  [ -s "$KDESK_TMP/commits" ] || return 0
  repo_git diff-tree --stdin -r -m --root -z --raw --no-commit-id --no-renames --no-abbrev \
    --diff-filter=AMT <"$KDESK_TMP/commits" >"$KDESK_TMP/raw" || return 1
  repo_git log --no-walk --stdin --format=%B <"$KDESK_TMP/commits" >"$KDESK_TMP/messages" || return 1
  secrets_raw_records <"$KDESK_TMP/raw" | LC_ALL=C sort -z -u >"$KDESK_TMP/records"
  while IFS= read -r -d '' record; do
    path="${record#* }"
    if ! manifest_allows "$path"; then
      ui_error "blocked: not allowed by the manifest: $(secrets_mask "$path")"
      blocked=1
    fi
  done <"$KDESK_TMP/records"
  printf '@messages commit message\0' >>"$KDESK_TMP/records"
  secrets_scan_records "$KDESK_TMP/records" || blocked=1
  return $blocked
}
