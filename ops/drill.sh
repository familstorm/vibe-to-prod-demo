#!/usr/bin/env bash
# The whole story on one machine: release, a bad release, rollback, backup, restore. Everything is deleted at the end.
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME=vtp-drill PORT=${PORT:-8097} DB_PASSWORD=drill APP_DB_PASSWORD=drill SMOKE_TOKEN=alice-demo
export MODEL_KEY= APP_IMAGE=vtp-drill:v1
if [ -f .env ]; then echo "this folder has an .env file, run the drill in a clean copy"; exit 1; fi
trap 'docker compose --progress quiet --profile ops down -v --remove-orphans' EXIT
docker compose --progress quiet --profile ops down -v --remove-orphans
mkdir -p backups

echo "1. Build, and put version 1 live"
docker build -q -t vtp-drill:v1 . >/dev/null
docker compose --progress quiet up -d --wait db
docker compose --progress quiet run --rm migrate
docker compose exec -T db psql -qU postgres -d notes < db/seed.sql
ops/release.sh vtp-drill:v1
curl -fsS -H "authorization: Bearer $SMOKE_TOKEN" -d '{"question":"When is the launch?"}' "http://127.0.0.1:$PORT/ask"

echo; echo "2. Version 2 starts and looks healthy, but nobody can read a note"
docker build -q -t vtp-drill:v2 - >/dev/null <<'D'
FROM vtp-drill:v1
USER root
RUN sed -i 's/select id, body from notes/select id, content from notes/' src/app.ts
USER node
D
code=0
ops/release.sh vtp-drill:v2 || code=$?
[ "$code" -eq 1 ] || { echo "expected a rollback, got exit code $code"; exit 1; }
ops/smoke.sh "http://127.0.0.1:$PORT"
echo "users can read their notes again"

echo; echo "3. Back up, then restore into an empty server"
file=$(ops/backup.sh)
ops/restore-drill.sh "$file" vtp-drill:v1
rm "$file" "$file.fingerprint"
