#!/bin/sh
# Renders the header to ../header.gif: an MP4 from Remotion, then a GIF with one shared palette (small and clean).
set -eu
cd "$(dirname "$0")/.."
[ -f public/CaskaydiaMono.ttf ] || sh scripts/font.sh
mkdir -p out
pnpm exec remotion render src/index.ts Header out/header.mp4 --log=error
ffmpeg -loglevel error -y -i out/header.mp4 \
  -vf "fps=15,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
  ../header.gif
ls -l ../header.gif
