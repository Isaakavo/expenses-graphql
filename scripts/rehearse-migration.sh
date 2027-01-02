#!/usr/bin/env bash
set -euo pipefail

dump=${1:?usage: scripts/rehearse-migration.sh <production dump (.dump or .sql)>}
[[ -r $dump ]] || { echo "Cannot read $dump"; exit 2; }
cd "$(dirname "$0")/.."

db=migration_rehearsal
work=$(mktemp -d)
server_container=""
client_container=""
cleanup() {
  [[ -n $client_container ]] && docker rm -f "$client_container" >/dev/null
  [[ -n $server_container ]] && docker rm -f "$server_container" >/dev/null
  rm -rf "$work"
}
trap cleanup EXIT

# Restores need a client at least as new as the one that made the dump, whatever version the server runs
start_client() {
  client_container=migration-rehearsal-client-$$
  docker run -d --name "$client_container" --network "$1" "postgres:${REHEARSAL_CLIENT_MAJOR:-16}" sleep infinity >/dev/null
  pg() { docker exec -i "$client_container" "$@"; }
}

if [[ -z ${REHEARSAL_SERVER_URL:-} ]]; then
  server_container=migration-rehearsal-$$
  docker run -d --name "$server_container" -e POSTGRES_PASSWORD=postgres -p 127.0.0.1::5432 \
    "postgres:${REHEARSAL_PG_MAJOR:-15}" >/dev/null
  server=postgres://postgres:postgres@127.0.0.1:5432
  node_server=postgres://postgres:postgres@$(docker port "$server_container" 5432/tcp | head -1)
  start_client "container:$server_container"
  until pg pg_isready -h 127.0.0.1 -q; do sleep 1; done
else
  server=${REHEARSAL_SERVER_URL%/}
  [[ $server =~ @(127\.0\.0\.1|localhost)(:[0-9]+)?$ ]] || { echo "Refusing a server that is not local"; exit 2; }
  node_server=$server
  if docker info >/dev/null 2>&1; then
    start_client host
  else
    pg() { "$@"; }
  fi
fi

query() { pg psql -X -qAt -v ON_ERROR_STOP=1 "$server/$1" -c "$2"; }

# A fly proxy also listens on localhost, so only an empty server counts as throwaway
others=$(query postgres "SELECT count(*) FROM pg_database WHERE NOT datistemplate AND datname NOT IN ('postgres', '$db')")
[[ $others == 0 ]] || { echo "Refusing a server that holds other databases"; exit 2; }

query postgres "DROP DATABASE IF EXISTS $db"
query postgres "CREATE DATABASE $db"

as_sql() {
  if [[ $(head -c 5 "$dump") == PGDMP ]]; then
    pg pg_restore --no-owner --no-privileges -f - <"$dump"
  else
    cat "$dump"
  fi
}

as_sql | grep -v '^SET transaction_timeout' | pg psql -X -q -v ON_ERROR_STOP=1 "$server/$db" >/dev/null

failed=0
check() {
  if [[ $1 == 0 ]]; then echo "PASS  $2"; else echo "FAIL  $2"; failed=1; fi
}

sequelize() {
  NODE_ENV=production DATABASE_URL="$node_server/$db" npx sequelize-cli "$@"
}

applied() { query $db 'SELECT name FROM "SequelizeMeta" ORDER BY name'; }

schema() {
  pg pg_dump --schema-only --no-owner --no-privileges "$server/$db" | grep -vE '^(--|\\(un)?restrict|$)'
}

tables() {
  query $db "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'SequelizeMeta' ORDER BY 1"
}

columns() {
  query $db "SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '$1'"
}

fingerprint() {
  query $db "SELECT count(*) || ' rows ' || md5(coalesce(string_agg(t::text, ',' ORDER BY t::text), ''))
    FROM (SELECT $2 FROM public.\"$1\") t" 2>/dev/null || echo missing
}

declare -A original_columns original_data
for table in $(tables); do
  original_columns[$table]=$(columns "$table")
  original_data[$table]=$(fingerprint "$table" "${original_columns[$table]}")
done

compare_data() {
  local table now changed=0
  for table in "${!original_data[@]}"; do
    now=$(fingerprint "$table" "${original_columns[$table]}")
    if [[ $now != "${original_data[$table]}" ]]; then
      echo "      $table: ${original_data[$table]%% rows*} rows before, ${now%% rows*} after, content differs"
      changed=1
    fi
  done
  return $changed
}

before=$(applied)
pending=$(comm -23 <(ls migrations | grep -E '\.cjs$' | sort) <(echo "$before" | sort))
[[ -n $pending ]] || { echo "No pending migrations for this dump"; exit 2; }
count=$(echo "$pending" | wc -l)
echo "Server: $(query $db 'SHOW server_version')"
echo "Pending migrations:"
echo "$pending" | sed 's/^/      /'
schema >"$work/schema.before"

unguarded=$(echo "$pending" | while read -r file; do grep -q lock_timeout "migrations/$file" || echo "$file"; done)
if [[ -n $unguarded ]]; then echo "WARN  no lock_timeout in: $(echo $unguarded)"; fi

start=$(date +%s)
status=0
sequelize db:migrate >"$work/up.log" 2>&1 || status=$?
check $status "migrate ($(($(date +%s) - start))s)"
[[ $status == 0 ]] || { cat "$work/up.log"; exit 1; }

echo "Data after migrating (every difference must be intended):"
if compare_data; then echo "      no existing column changed"; fi

status=0
for ((i = 0; i < count; i++)); do
  sequelize db:migrate:undo >"$work/undo.log" 2>&1 || { status=1; cat "$work/undo.log"; break; }
done
check $status "undo"

status=0
[[ $(applied) == "$before" ]] || status=1
check $status "undo leaves SequelizeMeta as it was"

status=0
compare_data || status=1
check $status "undo restores the data"

schema >"$work/schema.undone"
status=0
diff "$work/schema.before" "$work/schema.undone" || status=1
check $status "undo restores the schema"

status=0
sequelize db:migrate >"$work/up.log" 2>&1 || { status=1; cat "$work/up.log"; }
check $status "migrate again"

if [[ -n ${REHEARSAL_KEEP_DB:-} && -z $server_container ]]; then
  echo "Migrated database kept at $server/$db"
else
  query postgres "DROP DATABASE $db"
fi

exit $failed
