# Realistic secret layouts. Every value is assembled at run time so this
# repository never contains one.

shape_dir=".config/herdr-app/mods/shapes"

# shape <file> <content>: one case per file, so one save reports all of them.
shape() { put "$shape_dir/$1" "$2"; }

join() { printf '%s' "$@"; }

write_secret_shapes() {
  local s pat52 at
  s="$(fake_password)"
  at=@
  pat52="$(join a1b2c3d4e5f6g7h8i9j0 k1l2m3n4o5p6q7r8s9t0 u1v2w3x4y5z6)"
  SECRET_VALUES="$s $pat52 $(join P at'ssw0rd!2024' xyz) $(join S3cretPass 99)"
  shape ado_env "AZURE_DEVOPS_EXT_PAT=$pat52"
  shape ado_export "export AZURE_DEVOPS_PAT=\"$pat52\""
  shape ado_json "{\"pat\": \"$pat52\"}"
  shape aws_spaced "aws_secret_access_key = $(join wJalrXUtnFEMI/K7MDENG/ bPxRfiCY EXAMPLEKEY)"
  shape password_spaced "password = Ab1$s"
  shape password_symbols "password=$(join P "$at" 'ssw0rd!2024' xyz)"
  shape password_quoted_space "password = \"correct horse $(join 9 battery)\""
  shape password_json "{\"password\": \"$s\"}"
  shape postgres_url "url = postgres://admin:$(join p w)${at}host/db"
  shape connection_string "conn = \"Server=db;User Id=sa;Password=$(join S3cretPass 99);\""
  shape connection_first "Password=$(join S3cretPass 99);Server=db;"
  shape https_url "git clone https://user:$(join to ken)${at}dev.azure.com/org"
  shape bearer_header "Authorization: Bearer $s$s"
  shape bearer_curl "curl -H \"Authorization: Bearer abcdefgh$(join ijklmnop qrst)\" x"
  shape netrc_line "machine api.example.com login bob password $(join hunter 2abc)"
  shape netrc_split "machine api.example.com
login bob
password $(join swordfish only)"
  shape slack_hook "https://hooks.slack.com/$(join serv ices)/T00000000/B00000000/$(join XXXXXXXXXXXX XXXXXXXXXXXX)"
  shape groq "key $(join gs k_)Abc123Def456Ghi789Jkl012Mno345Pqr678"
  shape huggingface "key $(join h f_)AbcDefGhiJklMnoPqrStuVwxYzAbcDefGh"
  shape npm "key $(join np m_)Abc123Def456Ghi789Jkl012Mno345Pqr678"
  shape gitlab "key $(join glp at-)Abc123Def456Ghi789Jk"
  shape stripe "key $(join sk _live_)Abc123Def456Ghi789Jkl012"
  shape aws_session "key $(join AS IA)IOSFODNN7ABCDEF1"
  shape lua_long "local api_key = [[$s]]"
  shape lua_multiline "local api_key = [[
$s]]"
  printf 'first\ntoken %s\n' "$(fake_github_token)" |
    iconv -f UTF-8 -t UTF-16 >"$HOME/$shape_dir/utf16_bom"
  printf 'first\ntoken %s\n' "$(fake_github_token)" |
    iconv -f UTF-8 -t UTF-16LE >"$HOME/$shape_dir/utf16_le"
  printf 'first\npassword = %s\n' "$s" |
    iconv -f UTF-8 -t UTF-16 >"$HOME/$shape_dir/utf16_password"
}

test_realistic_secret_layouts_are_all_blocked() {
  fake_setup
  kd init >/dev/null
  write_secret_shapes
  run kd save --yes
  assert_eq "$RC" 1 "$OUT"
  local name line missing="" value
  for name in ado_env:1 ado_export:1 ado_json:1 aws_spaced:1 password_spaced:1 password_symbols:1 \
    password_quoted_space:1 password_json:1 postgres_url:1 connection_string:1 connection_first:1 \
    https_url:1 bearer_header:1 bearer_curl:1 netrc_line:1 netrc_split:3 slack_hook:1 groq:1 \
    huggingface:1 npm:1 gitlab:1 stripe:1 aws_session:1 lua_long:1 lua_multiline:2 utf16_bom:2 \
    utf16_le:2 utf16_password:2; do
    line="${name#*:}"
    case "$OUT" in
      *"$shape_dir/${name%:*}:$line "*) ;;
      *) missing="$missing $name" ;;
    esac
  done
  assert_eq "$missing" "" "not detected"
  for value in $SECRET_VALUES "$(fake_github_token)"; do
    assert_not_contains "$OUT" "$value" "a value was printed"
  done
  assert_eq "$(commit_count)" 0
  assert_eq "$(staged_files)" ""
}

test_ordinary_code_is_not_reported() {
  fake_setup
  kd init >/dev/null
  put ".config/herdr-app/mods/my mod/ordinary.lua" 'local token = self.token
password = props.password
api_key = os.getenv("X")
local secret = nil
if token == nil then return end
api_key = vim.env.OPENAI_API_KEY,
headers.Authorization = "Bearer " .. token
local pat = "^(%w+)://([^:]+):([^@]+)@"
local url = string.format("https://%s:%s@host", user, pass)
local token = response2Token
local password = ""
export API_KEY="$API_KEY"
TOKEN=$(gh auth token)
-- Enter your password when asked
local compat = "1.2.3-beta"
local path = "/usr/local/bin"'
  put ".config/herdr-app/mods/my mod/ordinary.ts" 'const x = { apiKey: process.env.KEY, token: response.token };
const secret: Uint8Array = new Uint8Array(32);
interface A { token?: string; password: String }
const apiKey = apiKey2Value;
{ token: tok3nValue, secret: secr3tValue }
const token = await fetchToken1();
headers["Authorization"] = `Bearer ${apiKey}`;
const pwd = process.cwd();
const row = { key: "token", label: "Token" };
const password = this._password1;
const token = tokens[index];
// see https://example.com/docs and postgres://user@localhost/db
// ssh://git@host.example/repo https://localhost:8080/@scope/pkg
// Bearer authentication is described in the docs
const secretName = "my-secret-name";'
  put ".config/herdr-app/mods/my mod/icon.svg" '<svg><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10sk-1.2-3.4zAIza1 hf 2gsk 3"/></svg>'
  run kd save --yes
  assert_eq "$RC" 0 "false positive: $OUT"
  assert_not_contains "$OUT" "blocked"
}

test_secret_file_names_are_never_tracked() {
  fake_setup
  kd init >/dev/null
  local name
  for name in prod.env secrets.json auth.json .npmrc .netrc hosts.yml; do
    put ".config/herdr-app/mods/my mod/$name" "x"
  done
  run kd save --yes
  assert_eq "$RC" 0 "$OUT"
  for name in prod.env secrets.json auth.json .npmrc .netrc hosts.yml; do
    assert_no_line "$(committed_files)" ".config/herdr-app/mods/my mod/$name"
    kgit add -f -- "$HOME/.config/herdr-app/mods/my mod/$name"
    run kgit commit -m manual
    [ "$RC" -ne 0 ] || fail "$name was committed by hand"
    kgit reset -q
  done
}

test_a_token_in_a_file_name_is_blocked_and_masked() {
  fake_setup
  kd init >/dev/null
  put ".config/herdr-app/mods/my mod/$(fake_github_token).txt" "harmless"
  run kd save --yes
  assert_eq "$RC" 1 "$OUT"
  assert_contains "$OUT" "file name"
  assert_contains "$OUT" "***"
  assert_not_contains "$OUT" "$(fake_github_token)"
  assert_eq "$(commit_count)" 0
}
