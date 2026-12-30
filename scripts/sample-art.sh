#!/usr/bin/env bash
# Copies the server's artwork into the preview app, which has no server to load it from.
set -euo pipefail
cd "$(dirname "$0")/.."
# The first set of level art (frame_vip_1, entrance_svip_1 ...) is no longer used; own_* took its place.
for file in server/artwork/{own,badge,frame,entrance,bubble,banner,name_tag,mic_wave,background}_*.webp; do
  case "$file" in */frame_vip_* | */frame_svip_* | */entrance_svip_*) ;; *) cp "$file" app/assets/sample/ ;; esac
done
