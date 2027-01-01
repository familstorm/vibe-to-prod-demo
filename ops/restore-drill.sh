#!/usr/bin/env bash
# Restores a backup into an empty server, compares it, and runs the app on it. The live data is not touched.
# Usage: ops/restore-drill.sh FILE IMAGE
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi
start=$SECONDS
net="vtp-restore-$$"
trap 'docker rm -fv "$net-db" "$net-app" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true' EXIT
docker network create "$net" >/dev/null
docker run -d --name "$net-db" --network "$net" -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=notes postgres:16-alpine >/dev/null
db() { docker exec -i "$net-db" "$@"; }
for _ in $(seq 60); do db pg_isready -q -U postgres -d notes -h 127.0.0.1 && break; sleep 0.5; done

# A dump does not contain roles. Without this line the restore stops at the first grant.
db psql -qU postgres -c "create role app login password 'drill'"
db pg_restore -U postgres -d notes --exit-on-error < "$1"

restored=$(db psql -v ON_ERROR_STOP=1 -U postgres -d notes -At < ops/fingerprint.sql)
echo "$restored"
[ "$(echo "$restored" | wc -l)" -eq 3 ] && [ "$restored" = "$(cat "$1.fingerprint")" ] || { echo "RESTORE DIFFERS from the live data at backup time"; exit 1; }

docker run -d --name "$net-app" --network "$net" -p 127.0.0.1::8080 \
  -e DATABASE_URL="postgres://app:drill@$net-db/notes" "$2" >/dev/null
port=$(docker port "$net-app" 8080 | head -1 | sed 's/.*://')
for _ in $(seq 40); do curl -fs -o /dev/null "http://127.0.0.1:$port/healthz" 2>/dev/null && break; sleep 0.5; done
ops/smoke.sh "http://127.0.0.1:$port"
echo "RESTORED and working in $((SECONDS - start)) s"
