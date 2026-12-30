#!/usr/bin/env bash
# Starts the built server and panel on a throwaway database and drives the panel in a browser.
# Needs: PostgreSQL (OWNER_URL, an owner account), Redis, `npm run build` done in server/ and admin/, and Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER_URL=${OWNER_URL:-postgres://postgres:postgres@127.0.0.1:5432}
NAME=mehfil_e2e_$$
psql -q "$OWNER_URL/postgres" -c "CREATE DATABASE $NAME"
export NODE_ENV=production PORT=4100 HOST=127.0.0.1 REDIS_URL=${REDIS_URL:-redis://127.0.0.1:6379/8} DATABASE_URL="$OWNER_URL/$NAME" ADMIN_PANEL_URL=http://localhost:3100 TRUST_PROXY_HOPS=1
JWT_SECRET=$(openssl rand -hex 32) OTP_SECRET=$(openssl rand -hex 32) MFA_ENCRYPTION_KEY=$(openssl rand -base64 32)
export JWT_SECRET OTP_SECRET MFA_ENCRYPTION_KEY
PIDS=()
cleanup() { for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done; wait 2>/dev/null || true; psql -q "$OWNER_URL/postgres" -c "DROP DATABASE IF EXISTS $NAME WITH (FORCE)"; }
trap cleanup EXIT
(cd server && node dist/src/cli/migrate.js)
LINK=$(cd server && node dist/src/cli/create-admin.js owner@example.com "Test Owner" | grep http)
psql -q "$DATABASE_URL" -c "WITH u AS (INSERT INTO users (username, phone) VALUES ('test_sana', '+923001112233') RETURNING id) INSERT INTO profiles (user_id, display_name) SELECT id, 'Test Sana' FROM u"
# A ticket with a small PNG and a report, as the app would create them.
psql -q "$DATABASE_URL" <<'SQL'
WITH u AS (INSERT INTO users (username) VALUES ('test_bilal') RETURNING id) INSERT INTO profiles (user_id, display_name, language) SELECT id, 'Test Bilal', 'ur' FROM u;
WITH t AS (INSERT INTO support_tickets (user_id, subject, category, transaction_reference) SELECT id, 'Coins missing', 'recharge', 'JC-TEST-1' FROM users WHERE username = 'test_bilal' RETURNING id, user_id),
  m AS (INSERT INTO support_messages (ticket_id, user_id, body) SELECT id, user_id, 'I paid but my coins did not arrive.' FROM t RETURNING id, user_id)
INSERT INTO attachments (user_id, support_message_id, mime, bytes) SELECT user_id, id, 'image/png', decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') FROM m;
INSERT INTO reports (reporter_id, kind, target_user_id, details, evidence) SELECT b.id, 'harassment', s.id, 'Keeps insulting people in the room.',
  '{"user": {"publicId": 10000001, "username": "test_sana", "displayName": "Test Sana"}, "messages": [{"id": 1, "reported": true, "senderPublicId": 10000001, "senderName": "Test Sana", "kind": "text", "body": "An unkind message", "createdAt": "2026-12-30T05:00:00Z"}]}'
  FROM users b, users s WHERE b.username = 'test_bilal' AND s.username = 'test_sana';
SQL
node server/dist/src/main.js & PIDS+=($!)
(cd admin && API_URL=http://127.0.0.1:4100 exec node node_modules/next/dist/bin/next start -p 3100) & PIDS+=($!)
for _ in $(seq 60); do curl -sf http://127.0.0.1:4100/health >/dev/null && curl -sf http://localhost:3100/login >/dev/null && break; sleep 0.5; done
LINK="$LINK" node scripts/e2e.mjs
