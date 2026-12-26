#!/bin/bash
# Restores a backup into a NEW database, so the running one is never overwritten. docs/ops/BACKUP_AND_RESTORE.md
# explains how to check it and switch over.
#   docker compose -f infra/production/compose.yml exec -T postgres bash /ops/restore.sh <file name> <new database name>
set -euo pipefail

file=/backups/$(basename "${1:?Name the backup file}")
database=${2:?Name the new database}

[[ $database =~ ^[a-z][a-z0-9_]*$ ]] || { echo "Use only small letters, digits and _ in the name" >&2; exit 1; }
[[ -f $file ]] || { echo "No such file: $file" >&2; exit 1; }

# Fails when the name is taken.
createdb -U postgres --owner=creative "$database"
psql -v ON_ERROR_STOP=1 -q -U postgres -c "REVOKE ALL ON DATABASE $database FROM PUBLIC"
pg_restore -U postgres -d "$database" --role=creative --no-owner --exit-on-error "$file"
psql -At -U postgres -d "$database" -c \
  "SELECT 'Restored ' || count(*) || ' migrations into $database' FROM _prisma_migrations WHERE finished_at IS NOT NULL"
