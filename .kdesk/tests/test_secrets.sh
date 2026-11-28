plant() { # plant <content>
  fake_setup
  kd init >/dev/null
  put ".config/herdr-app/mods/my mod/config file.js" "line one
$1
line three"
}

assert_blocked() { # assert_blocked <secret value>
  run kd save --yes
  assert_eq "$RC" 1 "save should be blocked ($OUT)"
  assert_contains "$OUT" ".config/herdr-app/mods/my mod/config file.js:2"
  assert_not_contains "$OUT" "$1" "the secret value must not be printed"
  assert_eq "$(commit_count)" 0
  assert_eq "$(staged_files)" "" "nothing may stay staged"
}

test_github_token_aborts_save() {
  plant "const t = '$(fake_github_token)';"
  assert_blocked "$(fake_github_token)"
}

test_every_token_shape_is_blocked() {
  local value
  plant "placeholder"
  for value in \
    "$(fake_openai_key)" \
    "s$(printf k)-ant-api03-Abc123Def456Ghi789Jkl012Mno" \
    "github_$(printf pat)_11ABCDEFG0aaaaaaaaaaaa_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb1" \
    "AI$(printf za)SyA1234567890abcdefghijklmnopqrstuv" \
    "xox$(printf b)-123456789012-abcdefghijkl" \
    "AK$(printf IA)IOSFODNN7ABCDEF1" \
    "ey$(printf J)hbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N" \
    "-----BEGIN $(printf RSA) PRIVATE KEY-----" \
    "-----BEGIN $(printf OPENSSH) PRIVATE KEY-----"; do
    put ".config/herdr-app/mods/my mod/config file.js" "line one
x $value
line three"
    assert_blocked "$value"
  done
}

test_assigned_secret_values_are_blocked() {
  local line v
  v="$(fake_password)"
  plant "placeholder"
  for line in \
    'const apiKey = "'"$v"'";' \
    '"client_secret": "'"$v"'"' \
    "password: '$v'" \
    "GITHUB_TOKEN=${v}4Kd1" \
    "export API_KEY=${v}4Kd1" \
    "access_token: ${v}4Kd1"; do
    put ".config/herdr-app/mods/my mod/config file.js" "line one
$line
line three"
    assert_blocked "$v"
  done
}

test_ordinary_code_and_svg_are_not_blocked() {
  fake_setup
  kd init >/dev/null
  put ".config/herdr-app/mods/my mod/icon.svg" '<svg><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10sk-1.2-3.4-5.6-7.8-9.10-11.12-13.14zAIza1 2 3"/></svg>'
  put ".config/herdr-app/mods/my mod/code.js" 'const token = getToken(credentials);
const tokenizer = "cl100k_base_v2";
const TOKEN_KEY = "omarchy-ai-usage.token";
const apiKey = "ANTHROPIC_API_KEY";
const cls = "desk-accessory-wrapper-component-name";
const secret = process.env.CLIENT_SECRET;
const password = "${PASSWORD_FROM_ENV}";
{ token: response.token, max_tokens: 200000 }
api_key = "cmd:op read op://vault/item"
accent_token = "surface.primary"'
  run kd save --yes
  assert_eq "$RC" 0 "false positive: $OUT"
}

test_emails_warn_but_do_not_block() {
  plant "author: someone$(printf @)company.example"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_contains "$OUT" "email"
  assert_contains "$OUT" "config file.js:2"
  assert_not_contains "$OUT" "company.example"
}

test_allowlist_silences_one_specific_finding() {
  local id
  plant "const apiKey = \"$(fake_password)\";"
  run kd save --yes
  assert_eq "$RC" 1
  id="$(printf '%s\n' "$OUT" | sed -n 's/.*\[allow: \([0-9a-f]*\)\].*/\1/p' | head -n 1)"
  [ -n "$id" ] || fail "no allow id in: $OUT"
  printf '%s .config/herdr-app/mods/my mod/config file.js\n' "$id" >>"$HOME/.kdesk/manifest/secrets-allow"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  put ".config/herdr-app/mods/my mod/config file.js" "const apiKey = \"another$(printf 9)Value1\";"
  run kd save --yes
  assert_eq "$RC" 1 "a different value must still be blocked ($OUT)"
}

test_pre_commit_hook_blocks_a_manual_commit_with_a_token() {
  fake_setup
  kd init >/dev/null
  put .config/nvim/init.lua "local t = '$(fake_github_token)'"
  kgit add -f -- "$HOME/.config/nvim/init.lua"
  run kgit commit -m manual
  [ "$RC" -ne 0 ] || fail "commit should be blocked"
  assert_contains "$OUT" ".config/nvim/init.lua:1"
  assert_not_contains "$OUT" "$(fake_github_token)"
  assert_eq "$(commit_count)" 0
}

test_pre_commit_hook_blocks_excluded_forbidden_and_outside_files() {
  fake_setup
  kd init >/dev/null
  local path
  for path in .config/herdr-app/shared.json ".config/herdr-app/mods/my mod/.env" Documents/diary.txt; do
    kgit add -f -- "$HOME/$path"
    run kgit commit -m manual
    [ "$RC" -ne 0 ] || fail "commit of $path should be blocked"
    assert_contains "$OUT" "$path"
    assert_eq "$(commit_count)" 0
    kgit update-index --force-remove -- "$path"
  done
  kgit add -- "$HOME/.config/nvim/init.lua"
  run kgit commit -m clean
  assert_eq "$RC" 0 "a clean manual commit must pass: $OUT"
}

test_the_tooling_itself_passes_the_guard() {
  kd init >/dev/null
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
}

test_binary_files_are_checked_for_tokens_but_not_for_emails() {
  fake_setup
  kd init >/dev/null
  local asset="$HOME/.config/herdr-app/backgrounds/omarchy/noise.webp"
  mkdir -p "$(dirname "$asset")"
  printf 'RIFF\0\0 a%sb.cd \0\1\2' @ >"$asset"
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  assert_not_contains "$OUT" "noise.webp:"
  printf 'RIFF\0\0 %s \0\1\2' "$(fake_github_token)" >"$asset"
  run kd save --yes
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "noise.webp:1"
}
