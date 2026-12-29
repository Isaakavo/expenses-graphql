#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/backup-prod.sh --config FILE [options]

Downloads a pg_dump -Fc of the production database into backups/ through a temporary fly proxy, which it closes
when it finishes. It only runs pg_dump and pg_restore --list: no query reads a row.

The connection details live outside the repository, in the environment or in a KEY=VALUE file:
  PROD_DB_APP            Fly Postgres app
  PROD_DB_USER           database user
  PROD_DB_NAME           database name
  PROD_DB_PASSWORD_FILE  file with the password, alone or as a .pgpass line

Options:
  --config FILE         read the PROD_DB_* values from FILE (the environment wins over it)
  --password-file FILE  same as PROD_DB_PASSWORD_FILE
  --user NAME           same as PROD_DB_USER
  --db NAME             same as PROD_DB_NAME
  --app NAME            same as PROD_DB_APP
  --port PORT           local port for the proxy (default: 15432)
  --out FILE            where to write the dump (default: backups/prod-YYYYMMDD-HHMMSS.dump)

Without a local pg_dump, or with BACKUP_CLIENT_MAJOR set, it runs pg_dump from the postgres Docker image of that
major version (default 16).
EOF
}

repo_dir="$(cd "$(dirname "$0")/.." && pwd)"

config_file=""
password_file="${PROD_DB_PASSWORD_FILE:-}"
db_user="${PROD_DB_USER:-}"
db_name="${PROD_DB_NAME:-}"
fly_app="${PROD_DB_APP:-}"
port=15432
out_file=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --config) config_file="${2:?--config needs a file}" ;;
    --password-file) password_file="${2:?--password-file needs a file}" ;;
    --user) db_user="${2:?--user needs a name}" ;;
    --db) db_name="${2:?--db needs a name}" ;;
    --app) fly_app="${2:?--app needs a name}" ;;
    --port) port="${2:?--port needs a number}" ;;
    --out) out_file="${2:?--out needs a file}" ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      exit 1
      ;;
  esac
  shift 2
done

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
fail() {
  printf '\033[1;31mError:\033[0m %s\n' "$*" >&2
  exit 1
}

# Parsed instead of sourced so the file can't run code
read_config() {
  local key value
  [[ -r "$config_file" ]] || fail "cannot read $config_file"
  while IFS='=' read -r key value || [[ -n "$key" ]]; do
    value="${value%$'\r'}"
    value="${value#[\"\']}"
    value="${value%[\"\']}"
    case "$key" in
      PROD_DB_APP) fly_app="${fly_app:-$value}" ;;
      PROD_DB_USER) db_user="${db_user:-$value}" ;;
      PROD_DB_NAME) db_name="${db_name:-$value}" ;;
      PROD_DB_PASSWORD_FILE) password_file="${password_file:-${value/#\~/$HOME}}" ;;
    esac
  done <"$config_file"
}

[[ -n "$config_file" ]] && read_config

missing=""
[[ -n "$fly_app" ]] || missing+=" PROD_DB_APP"
[[ -n "$db_user" ]] || missing+=" PROD_DB_USER"
[[ -n "$db_name" ]] || missing+=" PROD_DB_NAME"
[[ -n "$password_file" ]] || missing+=" PROD_DB_PASSWORD_FILE"
[[ -z "$missing" ]] || fail "missing$missing; pass --config FILE or see --help"
[[ -r "$password_file" ]] || fail "cannot read $password_file"
command -v fly >/dev/null || fail "fly is not installed"

password_line="$( (grep -v '^#' "$password_file" || true) | head -n 1 | tr -d '\r\n')"
# A .pgpass line is host:port:database:user:password, and the password may contain colons
if [[ "$password_line" =~ ^[^:]*:[^:]*:[^:]*:[^:]*:(.+)$ ]]; then
  PGPASSWORD="${BASH_REMATCH[1]}"
else
  PGPASSWORD="$password_line"
fi
[[ -n "$PGPASSWORD" ]] || fail "$password_file is empty"
export PGPASSWORD

mkdir -p "$repo_dir/backups"
out_file="${out_file:-$repo_dir/backups/prod-$(date +%Y%m%d-%H%M%S).dump}"
partial_file="$out_file.partial"

if [[ -z "${BACKUP_CLIENT_MAJOR:-}" ]] && command -v pg_dump >/dev/null; then
  pg() { "$@"; }
else
  command -v docker >/dev/null || fail "install pg_dump or docker"
  pg() { docker run --rm -i --network host -e PGPASSWORD "postgres:${BACKUP_CLIENT_MAJOR:-16}" "$@"; }
fi

port_open() { (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; }

port_open && fail "port $port is already in use; close the other proxy or pass --port"

proxy_pid=""
cleanup() {
  local status=$?
  if [[ -n "$proxy_pid" ]]; then
    kill "$proxy_pid" 2>/dev/null || true
    wait "$proxy_pid" 2>/dev/null || true
  fi
  rm -f "$partial_file"
  exit "$status"
}
trap cleanup EXIT

log "Opening fly proxy on port $port"
fly proxy "$port:5432" -a "$fly_app" >/dev/null 2>&1 &
proxy_pid=$!

for _ in $(seq 1 30); do
  port_open && break
  kill -0 "$proxy_pid" 2>/dev/null || fail "fly proxy stopped; run fly auth login and try again"
  sleep 1
done
port_open || fail "fly proxy did not open port $port in 30 seconds"

log "Dumping the production database"
umask 077
pg pg_dump -Fc --no-owner --no-privileges -h 127.0.0.1 -p "$port" -U "$db_user" -d "$db_name" >"$partial_file" ||
  fail "pg_dump failed; check the user, database name and password"

[[ "$(head -c 5 "$partial_file")" == PGDMP ]] || fail "the dump is not a pg_dump custom-format file"
entries=$(pg pg_restore --list <"$partial_file" | grep -cv '^;')
mv "$partial_file" "$out_file"

log "Saved $out_file ($(du -h "$out_file" | cut -f1), $entries archive entries)"
