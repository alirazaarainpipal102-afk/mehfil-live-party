#!/usr/bin/env bash
# Copies the server's artwork into the preview app, which has no server to load it from.
set -euo pipefail
cd "$(dirname "$0")/.."
cp server/artwork/frame_*.webp server/artwork/badge_*.webp server/artwork/entrance_svip_{1,5,10}.webp app/assets/sample/
