#!/bin/bash
# git "clean" filter for Herdr's settings.json (lib/gitattributes): the Spotify mod paints colors.accent with each
# cover and records what it wrote in shared.json ("omarchy-spotify.accent": {mine, orig}). While the file holds that
# accent, git sees the person's own one (orig) or none, so songs never show up as changes. A hand-made accent (not
# "mine") passes untouched, and so does everything else in the file. Reads the file on stdin, writes it on stdout.

input="$(cat; printf x)"
input="${input%x}"
pass() { printf '%s' "$input"; exit 0; }

state="$HOME/.config/herdr-app/shared.json"
[ -f "$state" ] || pass
mine="$(jq -r '."omarchy-spotify.accent".mine // empty' "$state" 2>/dev/null)" || pass
[ -n "$mine" ] || pass
current="$(printf '%s' "$input" | jq -r '.colors.accent // empty' 2>/dev/null)" || pass
[ "$current" = "$mine" ] || pass
orig="$(jq -r '."omarchy-spotify.accent".orig // empty' "$state" 2>/dev/null)"

# The same shape the mod writes (two-space JSON, a final newline), as if it had never painted the accent.
printf '%s' "$input" | jq --indent 2 --arg orig "$orig" '
  if $orig != "" then .colors.accent = $orig
  else del(.colors.accent) | if (.colors | length) == 0 then del(.colors) else . end end' 2>/dev/null || pass
