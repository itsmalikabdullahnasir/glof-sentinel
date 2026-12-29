#!/usr/bin/env bash
# Apply all migrations to a throwaway PostGIS container and run the access tests.
set -euo pipefail
cd "$(dirname "$0")/.."
name="glof-sentinel-test-$$"
docker run -d --rm --name "$name" --network none -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgis/postgis:17-3.5-alpine >/dev/null
trap 'docker stop -t 1 "$name" >/dev/null' EXIT
# The image restarts Postgres once during setup, so wait for the final start.
for _ in $(seq 60); do
  [ "$(docker logs "$name" 2>&1 | grep -c 'ready to accept connections')" -ge 2 ] && break
  sleep 1
done
sql() { docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres "$@"; }
echo 'create database glof template template0' | sql
sql -d glof < tests/local_shim.sql
for file in migrations/*.sql; do
  echo "migrate $file"
  sql -d glof -1 < "$file"
done
sql -d glof -t < tests/access_rules.sql 2>&1 | grep -v '^ *$'
echo 'All access tests passed.'
