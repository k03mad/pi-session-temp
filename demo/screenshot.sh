#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

src=demo/original.png
regions='roundrectangle 130,1100 815,1137 12,12 roundrectangle 130,1205 815,1242 12,12'

magick "$src" -channel RGB -evaluate multiply 0.61 +channel -depth 8 \
  "$src" \( +clone -evaluate set 0 -fill white -draw "$regions" -alpha off -depth 8 \) -composite \
  -fill 'rgba(107,159,255,0.07)' -stroke '#84b3ff' -strokewidth 3 -draw "$regions" \
  \( -clone 0 -crop 0x1140+0+0 +repage \) \
  \( -clone 0 -crop 0x35+0+500 +repage \) \
  \( -clone 0 -crop 0x0+0+1140 +repage \) -delete 0 -append \
  -chop 850x704+930+285 +repage -strip -define png:exclude-chunk=all screenshot.png

read -r width height <<< "$(magick identify -format '%w %h' demo/report.png)"
region="roundrectangle 130,216 $((130 + width)),$((216 + height)) 16,16"
magick "$src" -chop "850x$((1000 - height))+930+$((248 + height))" +repage \
  -channel RGB -evaluate multiply 0.61 +channel -depth 8 \
  \( demo/report.png \( -size "${width}x${height}" xc:black -fill white \
    -draw "roundrectangle 0,0 $((width - 1)),$((height - 1)) 16,16" \) \
    -alpha off -compose CopyOpacity -composite \) -compose Over -geometry +130+216 -composite \
  -fill 'rgba(107,159,255,0.07)' -stroke '#84b3ff' -strokewidth 3 -draw "$region" \
  -strip -define png:exclude-chunk=all cleanup.png
