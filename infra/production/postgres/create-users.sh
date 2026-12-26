#!/bin/bash
# Runs once, when the database folder is empty. Each program gets its own login that cannot read the other's data.
set -euo pipefail

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -v api="$API_DB_PASSWORD" -v temporal="$TEMPORAL_DB_PASSWORD" <<'SQL'
CREATE ROLE creative LOGIN PASSWORD :'api';
CREATE DATABASE creative_platform OWNER creative;
REVOKE ALL ON DATABASE creative_platform FROM PUBLIC;
-- Temporal's own tool creates its two databases.
CREATE ROLE temporal LOGIN CREATEDB PASSWORD :'temporal';
SQL
