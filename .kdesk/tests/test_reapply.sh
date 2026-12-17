# tools/reapply.py keeps our edits to herdr-omarchy's own files across the bar's update, which copies every
# upstream file over ours: it remembers our copy with the upstream one it came from, and merges them back.

REAPPLY="$KDESK_SRC/../.config/herdr-app/tools/reapply.py"
APP=".config/herdr-app"

# omarchy_upstream <main.js content>: commits a new upstream main to the fake clone and records it as applied.
omarchy_upstream() {
  local clone="$HOME/.cache/herdr-omarchy"
  mkdir -p "$clone/mods/omarchy-x" "$clone/layouts"
  printf '%s' "$1" >"$clone/mods/omarchy-x/main.js"
  printf '\x89PNG\r\n\x1a\n\xff\xfe' >"$clone/mods/omarchy-x/icon.png"   # upstream ships pictures too
  [ -f "$clone/layouts/omarchy.json" ] ||
    printf '{\n  "id": "root",\n  "theme": "tokyo-night",\n  "children": [\n    {\n      "id": "bar"\n    }\n  ]\n}\n' >"$clone/layouts/omarchy.json"
  git -C "$clone" init -q 2>/dev/null
  git -C "$clone" add -A && git -C "$clone" commit -qm up || fail "upstream commit"
  printf '{"omarchy-bar.update": {"sha": "%s"}}\n' "$(git -C "$clone" rev-parse HEAD)" >"$HOME/$APP/shared.json"
}

# What the bar's update does: upstream's files over ours, the layout keeping the person's theme.
omarchy_update() {
  local clone="$HOME/.cache/herdr-omarchy"
  cp "$clone/mods/omarchy-x/main.js" "$HOME/$APP/mods/omarchy-x/main.js"
  python3 - "$clone/layouts/omarchy.json" "$HOME/$APP/layouts/omarchy.json" <<'EOF'
import json, sys
nxt, mine = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
nxt["theme"] = mine["theme"]
open(sys.argv[2], "w").write(json.dumps(nxt, indent=2) + "\n")
EOF
}

reapply() { run python3 "$REAPPLY"; }

reapply_setup() {
  mkdir -p "$HOME/$APP/mods" "$HOME/$APP/layouts"
  omarchy_upstream $'one\ntwo\nthree\nfour\nfive\n'
  cp -R "$HOME/.cache/herdr-omarchy/mods/omarchy-x" "$HOME/$APP/mods/"
  # Our edits: a line in main.js, a block and a theme in the layout.
  printf 'one\ntwo OURS\nthree\nfour\nfive\n' >"$HOME/$APP/mods/omarchy-x/main.js"
  printf '{\n  "id": "root",\n  "theme": "matte-black",\n  "children": [\n    {\n      "id": "bar"\n    },\n    {\n      "id": "kdesk"\n    }\n  ]\n}\n' >"$HOME/$APP/layouts/omarchy.json"
  reapply
}

test_reapply_restores_our_edits_after_an_update() {
  reapply_setup
  omarchy_update
  assert_eq "$(sed -n 2p "$HOME/$APP/mods/omarchy-x/main.js")" "two" "the update put upstream's file back"
  reapply
  assert_eq "$(sed -n 2p "$HOME/$APP/mods/omarchy-x/main.js")" "two OURS" "our edit is back"
  assert_contains "$OUT" "omarchy-x/main.js"
  assert_contains "$(cat "$HOME/$APP/layouts/omarchy.json")" '"kdesk"' "our layout block is back"
  assert_contains "$(cat "$HOME/$APP/layouts/omarchy.json")" '"matte-black"' "the theme stays the person's"
}

test_reapply_merges_upstream_changes_with_ours() {
  reapply_setup
  omarchy_upstream $'one\ntwo\nthree\nfour\nFIVE NEW\n'
  omarchy_update
  reapply
  assert_eq "$(cat "$HOME/$APP/mods/omarchy-x/main.js")" $'one\ntwo OURS\nthree\nfour\nFIVE NEW' "both changes kept"
  # The next update starts from what was merged.
  omarchy_update
  reapply
  assert_eq "$(sed -n 2p "$HOME/$APP/mods/omarchy-x/main.js")" "two OURS"
}

test_reapply_leaves_a_conflict_alone_and_says_so() {
  reapply_setup
  omarchy_upstream $'one\ntwo THEIRS\nthree\nfour\nfive\n'
  omarchy_update
  reapply
  assert_eq "$RC" 1
  assert_contains "$OUT" "UPSTREAM CHANGED"
  assert_eq "$(sed -n 2p "$HOME/$APP/mods/omarchy-x/main.js")" "two THEIRS" "the file is left as the update wrote it"
  assert_contains "$(cat "$HOME/$APP/mods/omarchy-x/main.js.reapply-conflict")" "two OURS"
  # Run again before resolving: our saved copy must not be replaced by upstream's.
  reapply
  assert_contains "$(cat "$HOME/$APP/mods/omarchy-x/main.js.reapply-conflict")" "two OURS"
}

test_reapply_keeps_later_edits_of_ours() {
  reapply_setup
  printf 'one\ntwo OURS\nthree\nfour LATER\nfive\n' >"$HOME/$APP/mods/omarchy-x/main.js"
  reapply
  omarchy_update
  reapply
  assert_eq "$(sed -n 4p "$HOME/$APP/mods/omarchy-x/main.js")" "four LATER" "an edit made after the first run survives too"
}

test_reapply_moves_platform_key_sections_into_global() {
  reapply_setup
  # Mod Manager installs add per-platform sections this Herdr rejects, and then no key of the file works.
  printf '{"global": {"cmd-g": "mine"}, "terminal": {"ctrl-x": "terminal"},\n "macos": {"global": {"cmd-g": "theirs", "cmd-shift-g": "mod.open:side"}},\n "linux": {"global": {"cmd-g": "theirs", "ctrl-alt-g": "x"}}, "windows": {"global": {"alt-g": "y"}}}\n' >"$HOME/$APP/keys.json"
  reapply
  python3 - "$HOME/$APP/keys.json" <<'PY' || fail "keys.json not fixed: $(cat "$HOME/$APP/keys.json")"
import json, sys
k = json.load(open(sys.argv[1]))
assert sorted(k) == ["global", "terminal"], k
# Only this platform's section moves in; a key already bound stays.
added = {"cmd-shift-g": "mod.open:side"} if sys.platform == "darwin" else {"ctrl-alt-g": "x"}
assert k["global"] == {"cmd-g": "mine", **added}, k["global"]
assert k["terminal"] == {"ctrl-x": "terminal"}
PY
  assert_contains "$OUT" "keys.json"
}
