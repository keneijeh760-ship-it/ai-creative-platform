#!/bin/bash
# Writes one compressed backup and checks that it can be read. Run it from the repository on the server:
#   docker compose -f infra/production/compose.yml exec -T postgres bash /ops/backup.sh
set -euo pipefail
umask 077

keep_days=${KEEP_DAYS:-14}
file=/backups/creative_platform-$(date -u +%Y%m%dT%H%M%SZ).dump

# A half-written file never gets the final name.
trap 'rm -f "$file.part"' EXIT
pg_dump -U postgres -d creative_platform --format=custom --file="$file.part"
pg_restore --list "$file.part" > /dev/null
mv "$file.part" "$file"

find /backups -maxdepth 1 -name 'creative_platform-*.dump' -mtime "+$keep_days" -delete
echo "$file"
