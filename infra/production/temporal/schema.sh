#!/bin/sh
# Creates or updates Temporal's two databases. SQL_PASSWORD holds the password.
set -eu

for name in temporal:temporal temporal_visibility:visibility; do
  database=${name%%:*}
  tool() { temporal-sql-tool --plugin postgres12 --ep postgres -p 5432 -u temporal --db "$database" "$@"; }
  tool create
  tool setup-schema -v 0.0
  tool update-schema -d "/etc/temporal/schema/postgresql/v12/${name##*:}/versioned"
done
