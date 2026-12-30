#!/usr/bin/env bash
# Starts the built server and panel on a throwaway database and drives the panel in a browser.
# Needs: PostgreSQL (OWNER_URL, an owner account), Redis, `npm run build` done in server/ and admin/, and Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER_URL=${OWNER_URL:-postgres://postgres:postgres@127.0.0.1:5432}
NAME=mehfil_e2e_$$
# New numbers each run: codes are limited to one a minute.
number() { echo "$1$(shuf -i 1000000-9999999 -n 1)"; }
SANA=$(number 300) BILAL=$(number 301) SANA_PHONE=+92$(number 302) FRIEND_PHONE=+92$(number 303)
export SANA BILAL SANA_PHONE FRIEND_PHONE
psql -q "$OWNER_URL/postgres" -c "CREATE DATABASE $NAME"
export NODE_ENV=production PORT=4100 HOST=127.0.0.1 REDIS_URL=${REDIS_URL:-redis://127.0.0.1:6379/8} DATABASE_URL="$OWNER_URL/$NAME" ADMIN_PANEL_URL=http://localhost:3100 TRUST_PROXY_HOPS=1
export TEST_PHONES="$SANA_PHONE=731902,$FRIEND_PHONE=731902,+92$SANA=731902,+92$BILAL=731902"
JWT_SECRET=$(openssl rand -hex 32) OTP_SECRET=$(openssl rand -hex 32) MFA_ENCRYPTION_KEY=$(openssl rand -base64 32)
export JWT_SECRET OTP_SECRET MFA_ENCRYPTION_KEY
PIDS=()
OWNER_FILE=$(mktemp)
export OWNER_FILE
cleanup() { rm -f "$OWNER_FILE"; for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done; wait 2>/dev/null || true; psql -q "$OWNER_URL/postgres" -c "DROP DATABASE IF EXISTS $NAME WITH (FORCE)"; }
trap cleanup EXIT
(cd server && node dist/src/cli/migrate.js)
LINK=$(cd server && node dist/src/cli/create-admin.js owner@example.com "Test Owner" | grep http)
psql -q "$DATABASE_URL" -c "WITH u AS (INSERT INTO users (username, phone) VALUES ('test_sana', '$SANA_PHONE') RETURNING id) INSERT INTO profiles (user_id, display_name) SELECT id, 'Test Sana' FROM u"
psql -q "$DATABASE_URL" -c "WITH u AS (INSERT INTO users (username) VALUES ('test_bilal') RETURNING id) INSERT INTO profiles (user_id, display_name) SELECT id, 'Test Bilal' FROM u"
# A room with the owner on a microphone, as the app would leave it.
psql -q "$DATABASE_URL" -c "WITH r AS (INSERT INTO rooms (title, owner_id, status, live_since) SELECT 'Test Mehfil', id, 'live', now() FROM users WHERE username = 'test_bilal' RETURNING id, owner_id),
  v AS (INSERT INTO room_visits (room_id, user_id, seen_at) SELECT id, owner_id, now() + interval '1 hour' FROM r), m AS (INSERT INTO messages (room_id, sender_id, body) SELECT id, owner_id, 'Test message' FROM r)
  INSERT INTO microphone_seats (room_id, position, user_id, taken_at) SELECT id, n, CASE n WHEN 1 THEN owner_id END, CASE n WHEN 1 THEN now() END FROM r, generate_series(1, 8) n"
node server/dist/src/main.js & PIDS+=($!)
(cd admin && API_URL=http://127.0.0.1:4100 exec node node_modules/next/dist/bin/next start -p 3100) & PIDS+=($!)
for _ in $(seq 60); do curl -sf http://127.0.0.1:4100/health >/dev/null && curl -sf http://localhost:3100/login >/dev/null && break; sleep 0.5; done
LINK="$LINK" node scripts/e2e.mjs
user() { psql -q "$DATABASE_URL" -c "WITH u AS (INSERT INTO users (username, phone) VALUES ('$1', '$2') RETURNING id) INSERT INTO profiles (user_id, display_name) SELECT id, '$3' FROM u"; }
user host_sana "+92$SANA" 'Host Sana'
user agent_bilal "+92$BILAL" 'Agent Bilal'
node scripts/partner-e2e.mjs
