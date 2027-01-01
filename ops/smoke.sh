#!/usr/bin/env bash
# Does what a user does: writes a note and reads it back. Usage: ops/smoke.sh URL
set -euo pipefail
auth="authorization: Bearer ${SMOKE_TOKEN:?}"
text="release check $(date +%s)"
id=$(curl -fsS -m 10 -H "$auth" -d "{\"body\":\"$text\"}" "$1/notes" | tr -dc 0-9)
curl -fsS -m 10 -H "$auth" "$1/notes/$id" | grep -q "$text"
