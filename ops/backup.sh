#!/usr/bin/env bash
# Writes one backup file and prints its name. Copy it to another machine: a backup on the same disk is not a backup.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
file="backups/$(date -u +%Y%m%dT%H%M%SZ).dump"
export APP_IMAGE=${APP_IMAGE:-none}
docker compose exec -T db pg_dump -U postgres -Fc notes > "$file.part"
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d notes -At < ops/fingerprint.sql > "$file.fingerprint"
mv "$file.part" "$file" # a half-written file never looks like a backup
echo "$file"
