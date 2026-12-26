#!/usr/bin/env bash
# Starts the whole production compose file with throwaway passwords, checks every part, and removes it all.
# The three images must be built first. CI runs this; it needs Docker and about 4 GB of free memory.
set -euo pipefail
cd "$(dirname "$0")/../.."

work=$(mktemp -d)
secret() { openssl rand -hex 32; }
# The file storage and email addresses lead nowhere on purpose: starting must not depend on them.
cat > "$work/env" <<EOF
POSTGRES_PASSWORD=$(secret)
API_DB_PASSWORD=$(secret)
TEMPORAL_DB_PASSWORD=$(secret)
JWT_ACCESS_SECRET=$(secret)
API_ADDRESS=http://localhost
API_PUBLIC_URL=http://localhost:18000
CORS_ORIGINS=app://acp
SMTP_HOST=mail.invalid
SMTP_PORT=587
SMTP_FROM=test@mail.invalid
S3_ENDPOINT=https://storage.invalid
S3_PUBLIC_ENDPOINT=https://storage.invalid
S3_REGION=auto
S3_BUCKET=smoke-test
S3_ACCESS_KEY_ID=$(secret)
S3_SECRET_ACCESS_KEY=$(secret)
HTTP_PORT=18000
HTTPS_PORT=18443
SITE_PORT=18080
BACKUP_FOLDER=$work/backups
EOF
mkdir "$work/backups"

compose() { docker compose -p acp-smoke --env-file "$work/env" -f infra/production/compose.yml --profile site "$@"; }

finish() {
  code=$?
  if [ "$code" -ne 0 ]; then
    compose ps --all || true
    compose logs --no-color --tail 80 || true
  fi
  compose down --volumes --timeout 10 > /dev/null 2>&1 || true
  # The backups belong to root.
  sudo -n rm -rf "$work" 2> /dev/null || rm -rf "$work" || true
  exit "$code"
}
trap finish EXIT

wait_until_healthy() {
  for service in postgres temporal api worker ai-worker site; do
    status=missing
    for _ in $(seq 60); do
      id=$(compose ps --quiet "$service")
      status=$([ -n "$id" ] && docker inspect --format '{{.State.Health.Status}}' "$id" || echo missing)
      [ "$status" = healthy ] && break
      sleep 3
    done
    echo "$service: $status"
    [ "$status" = healthy ]
  done
}

echo "== Start"
compose up --detach --no-build
wait_until_healthy

echo "== The API answers through the front door"
curl --silent --show-error --fail --retry 10 --retry-all-errors --retry-delay 2 http://localhost:18000/health
echo

echo "== The website sends the headers from _headers"
if [ -f apps/site/dist/_headers ]; then dist=apps/site/dist; else dist=$work/site; docker cp "$(compose ps --quiet site)":/srv "$dist"; cp apps/site/public/_headers "$dist/"; fi
node scripts/check-site-headers.mjs http://localhost:18080 "$dist"

echo "== Nothing of ours runs as root"
for service in api worker ai-worker site; do
  user=$(compose exec -T "$service" id -u)
  echo "$service: user $user"
  [ "$user" != 0 ]
done

echo "== Backup and restore"
file=$(compose exec -T postgres bash /ops/backup.sh | tail -1)
compose exec -T postgres bash /ops/restore.sh "$file" restore_test
count() { compose exec -T postgres psql -At -U postgres -d "$1" -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'"; }
[ "$(count creative_platform)" -gt 1 ]
[ "$(count creative_platform)" = "$(count restore_test)" ]

echo "== Starting again changes nothing"
compose up --detach --no-build --force-recreate
wait_until_healthy

echo "All checks passed"
