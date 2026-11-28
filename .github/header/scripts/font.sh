#!/bin/sh
# Copies the Caskaydia Mono Nerd Font (the Herdr UI font) into public/, where Remotion loads it.
# It is not committed: the kdesk installer puts it in one of these folders.
set -eu
cd "$(dirname "$0")/.."
mkdir -p public
for dir in "$HOME/Library/Fonts" "$HOME/.local/share/fonts" /usr/share/fonts; do
  found=$(find "$dir" -name 'CaskaydiaMonoNerdFont-Regular.ttf' 2>/dev/null | head -n1)
  if [ -n "$found" ]; then cp "$found" public/CaskaydiaMono.ttf; echo "font: $found"; exit 0; fi
done
echo "Caskaydia Mono Nerd Font not found: run the kdesk installer or install it" >&2
exit 1
