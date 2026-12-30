#!/usr/bin/env bash
# Starts everything as deploy/start.sh does on the host, on a throwaway database, and runs the app's client code against it.
# Needs PostgreSQL, Redis, built server/ and admin/, and Flutter.
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER_URL=${OWNER_URL:-postgres://postgres:postgres@127.0.0.1:5432}
NAME=mehfil_app_$$ LOG=$(mktemp) PHONE=+92300$(shuf -i 1000000-9999999 -n 1) PHONE2=+92301$(shuf -i 1000000-9999999 -n 1) PHONE3=+92302$(shuf -i 1000000-9999999 -n 1) # a new number each run: codes are limited to one a minute
psql -q "$OWNER_URL/postgres" -c "CREATE DATABASE $NAME"
env NODE_ENV=production PORT=3300 REDIS_URL="${REDIS_URL:-redis://127.0.0.1:6379/6}" DATABASE_URL="$OWNER_URL/$NAME" TRUST_PROXY_HOPS=1 \
  JWT_SECRET="$(openssl rand -base64 32)" OTP_SECRET="$(openssl rand -base64 32)" MFA_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  BOOTSTRAP_ADMIN_EMAIL=owner@example.com TEST_PHONES="$PHONE=731902,$PHONE2=731902,$PHONE3=731902" AGORA_APP_ID="$(openssl rand -hex 16)" AGORA_APP_CERTIFICATE="$(openssl rand -hex 16)" deploy/start.sh >"$LOG" 2>&1 & PID=$!
trap 'kill $PID 2>/dev/null || true; wait $PID 2>/dev/null || true; psql -q "$OWNER_URL/postgres" -c "DROP DATABASE IF EXISTS $NAME WITH (FORCE)"' EXIT
for _ in $(seq 60); do curl -sf http://127.0.0.1:3300/api/health >/dev/null && break; sleep 0.5; done
curl -sf http://127.0.0.1:3300/api/health || { cat "$LOG"; exit 1; }
grep -q 'http://localhost:3300/setup#' "$LOG" || { echo "no setup link in the log"; exit 1; }
(cd app && TEST_DATABASE="$OWNER_URL/$NAME" TEST_PHONE="$PHONE" TEST_PHONES="$PHONE2 $PHONE3" API_URL=http://127.0.0.1:3300/api flutter test --no-pub tool/server_test.dart)
