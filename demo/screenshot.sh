#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

src=demo/original.png
regions='roundrectangle 130,1100 815,1137 12,12 roundrectangle 130,1205 815,1242 12,12'
size=$(magick identify -format '%wx%h' "$src")

magick "$src" -channel RGB -evaluate multiply 0.61 +channel -depth 8 \
  "$src" \( -size "$size" xc:black -fill white -draw "$regions" -alpha off -depth 8 \) -composite \
  -fill 'rgba(107,159,255,0.07)' -stroke '#84b3ff' -strokewidth 3 -draw "$regions" \
  \( -clone 0 -crop 0x1140+0+0 +repage \) \
  \( -clone 0 -crop 0x35+0+500 +repage \) \
  \( -clone 0 -crop 0x0+0+1140 +repage \) -delete 0 -append \
  -chop 850x704+930+285 +repage -strip -define png:exclude-chunk=all screenshot.png
