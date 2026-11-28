shell_files() {
  find "$KDESK_SRC/bin" "$KDESK_SRC/lib" "$KDESK_SRC/tests" -type f ! -name '*.awk' ! -name '*.jq'
  echo "$KDESK_SRC/install.sh"
}

test_every_shell_file_parses_with_system_bash() {
  local file count=0
  while IFS= read -r file; do
    /bin/bash -n "$file" || fail "syntax: $file"
    count=$((count + 1))
  done < <(shell_files)
  [ $count -gt 20 ] || fail "only $count files found"
}

test_no_bash_4_features() {
  local found
  found="$(shell_files | grep -v '/test_syntax\.sh$' | while IFS= read -r file; do
    grep -n -E 'declare -A|local -A|mapfile|readarray|wait -n|\$\{[A-Za-z_]+(,,|\^\^)' "$file" /dev/null
  done)"
  assert_eq "$found" ""
}

test_shellcheck_when_available() {
  local checker
  checker="$(PATH="$PATH:/opt/homebrew/bin:/usr/local/bin" command -v shellcheck)" || return 0
  "$checker" -S error -s bash "$KDESK_SRC/bin/kdesk" "$KDESK_SRC/install.sh" "$KDESK_SRC"/lib/*.sh \
    "$KDESK_SRC"/lib/*/*.sh || fail "shellcheck"
}

test_readme_covers_daily_use_and_platforms() {
  local readme text
  readme="$(cat "$KDESK_SRC/../.github/README.md")"
  for text in install.sh "kdesk init" "kdesk save" "kdesk files" "kdesk restore" "kdesk install" \
    "Not tracked" macOS Linux WSL experimental private; do
    assert_contains "$readme" "$text"
  done
}

test_readme_does_not_overpromise() {
  local readme
  readme="$(cat "$KDESK_SRC/../.github/README.md")"
  assert_not_contains "$readme" "can ever be committed"
  assert_contains "$readme" "--no-verify"
}
