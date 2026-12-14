#!/bin/bash
# git "clean" filter for Herdr's settings.json (lib/gitattributes): the Spotify mod paints colors.accent with each
# cover. While the file holds an accent the mod painted, git sees the person's own one (orig) or none, so songs never
# show up as changes. A hand-made accent passes untouched, and so does everything else in the file. Reads the file on
# stdin, writes it on stdout.
#
# What the mod painted: spotify-accent.json ({mine, prev, orig}), which it writes BEFORE settings.json, so both the
# new accent and the one still in the file (prev) count. Herdr writes shared.json ("omarchy-spotify.accent":
# {mine, orig}) only seconds later, so it is just the fallback for a mod that doesn't write the note yet.

input="$(cat; printf x)"
input="${input%x}"
pass() { printf '%s' "$input"; exit 0; }

app="$HOME/.config/herdr-app"
mark="$app/spotify-accent.json"
state="$app/shared.json"
if [ -f "$mark" ]; then
  read_state() { jq -r "$1 // empty" "$mark" 2>/dev/null; }
elif [ -f "$state" ]; then
  read_state() { jq -r ".\"omarchy-spotify.accent\"$1 // empty" "$state" 2>/dev/null; }
else
  pass
fi
mine="$(read_state .mine)"
prev="$(read_state .prev)"
[ -n "$mine$prev" ] || pass
current="$(printf '%s' "$input" | jq -r '.colors.accent // empty' 2>/dev/null)" || pass
[ -n "$current" ] || pass
[ "$current" = "$mine" ] || [ "$current" = "$prev" ] || pass
orig="$(read_state .orig)"

# The same shape the mod writes (two-space JSON, a final newline), as if it had never painted the accent.
printf '%s' "$input" | jq --indent 2 --arg orig "$orig" '
  if $orig != "" then .colors.accent = $orig
  else del(.colors.accent) | if (.colors | length) == 0 then del(.colors) else . end end' 2>/dev/null || pass
