#!/usr/bin/env bash
# Tests access rules and a two-person flow on a throwaway Postgres. Needs Docker and Node.
# First time: npm install && npx playwright install chromium
set -euo pipefail
cd "$(dirname "$0")"
export PGPORT=5544
docker run -d --rm --name square-up-test -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:$PGPORT:5432 postgres:16 >/dev/null
trap 'docker stop square-up-test >/dev/null' EXIT
until docker exec square-up-test psql -h 127.0.0.1 -U postgres -qc 'select 1' >/dev/null 2>&1; do sleep 1; done
docker exec -i square-up-test psql -U postgres -q -v ON_ERROR_STOP=1 < stub.sql
docker exec -i square-up-test psql -U postgres -q -v ON_ERROR_STOP=1 < ../../supabase/schema.sql
node rules.js
node two.js
