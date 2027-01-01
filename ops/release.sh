#!/usr/bin/env bash
# Puts one image live. If it does not work, puts the previous image back. Usage: ops/release.sh IMAGE
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi
url="http://127.0.0.1:${PORT:-8090}"
export APP_IMAGE=$1

# One release at a time. Otherwise a failed one could undo a good one.
lock=".release-${COMPOSE_PROJECT_NAME:-live}.lock"
mkdir "$lock" 2>/dev/null || { echo "another release is running. If not, delete $lock"; exit 3; }
trap 'rmdir "$lock"' EXIT

running=$(docker compose ps -q app)
old=${running:+$(docker inspect --format '{{.Image}}' "$running")} # the exact image, not its tag

start() {
  docker compose --progress quiet up -d --no-deps --wait --wait-timeout 60 app && ops/smoke.sh "$url"
}

docker compose --progress quiet up -d --wait db
docker compose --progress quiet run --rm migrate
if start; then
  echo "LIVE $1"
  exit 0
fi

echo "FAILED $1"
docker compose logs --tail 5 app
[ -n "$old" ] || { echo "there is no previous image to go back to"; exit 1; }
export APP_IMAGE=$old
start || { echo "THE PREVIOUS IMAGE FAILS TOO: a person must look now"; exit 2; }
echo "ROLLED BACK to $old"
exit 1
