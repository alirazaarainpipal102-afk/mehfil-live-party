#!/usr/bin/env bash
# One-service hosting: the admin panel answers on $PORT and passes /api/ to the server on the same machine.
set -euo pipefail
cd "$(dirname "$0")/.."
export ADMIN_PANEL_URL=${ADMIN_PANEL_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$PORT}} SERVE_APP_API=true API_URL=http://127.0.0.1:4000
(cd server && node dist/src/cli/migrate.js)
(cd server && PORT=4000 HOST=127.0.0.1 exec node --max-old-space-size=160 dist/src/main.js) &
for _ in $(seq 60); do curl -sf http://127.0.0.1:4000/health >/dev/null && break; sleep 0.5; done
(cd admin && exec node --max-old-space-size=160 node_modules/next/dist/bin/next start -p "$PORT") &
# If either stops, stop both: the host then restarts the service.
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
trap 'exit 143' TERM INT
wait -n
exit 1
