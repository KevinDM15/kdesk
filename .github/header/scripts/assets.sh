#!/bin/sh
# Copies what the header shows from this machine's Herdr setup into public/ (not committed): the UI font, the
# wallpaper and the icons, so the animation looks exactly like the setup this repository restores.
set -eu
cd "$(dirname "$0")/.."
APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
mkdir -p public/icons
for dir in "$HOME/Library/Fonts" "$HOME/.local/share/fonts" /usr/share/fonts; do
  font=$(find "$dir" -name 'CaskaydiaMonoNerdFont-Regular.ttf' 2>/dev/null | head -n1)
  bold=$(find "$dir" -name 'CaskaydiaMonoNerdFont-Bold.ttf' 2>/dev/null | head -n1)
  if [ -n "$font" ]; then
    cp "$font" public/CaskaydiaMono.ttf
    if [ -n "$bold" ]; then cp "$bold" public/CaskaydiaMono-Bold.ttf; fi
    break
  fi
done
[ -f public/CaskaydiaMono.ttf ] || { echo "Caskaydia Mono Nerd Font not found: run the kdesk installer" >&2; exit 1; }
cp "$APP/backgrounds/omarchy/kanagawa/1-kanagawa.webp" public/wallpaper.webp
for f in settings keyboard layers plus monitor server clock sidebar search chevron-down chevron-right x; do
  cp "$APP/mods/omarchy-chrome/$f.svg" public/icons/
done
for f in files ports docker notes spinner github; do cp "$APP/mods/omarchy-tabs/icons/$f.svg" public/icons/; done
cp "$APP/mods/omarchy-bar/omarchy.svg" "$APP/mods/omarchy-pane/browser/globe.svg" public/icons/
for f in prev pause next shuffle repeat; do cp "$APP/mods/omarchy-spotify/$f.svg" public/icons/; done
cp "$APP/mods/omarchy-toolbar/restore.svg" public/icons/
for f in claude nvim shell; do cp "$APP/icons/$f.svg" public/icons/; done
for f in _folder _folder_open folder_test folder_test_open shell markdown _file; do
  cp "$APP/mods/omarchy-files/icons/$f.svg" "public/icons/f-$f.svg"
done
echo "assets copied"
