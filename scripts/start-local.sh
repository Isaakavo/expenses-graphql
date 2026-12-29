#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/start-local.sh [options]
       scripts/start-local.sh down

Starts the local Postgres (docker compose service "db") and the backend with pnpm dev on
http://localhost:4000/graphql, in the foreground (Ctrl+C stops the backend; the database keeps running).

Options:
  --restore FILE    replace the local database with a pg_dump -Fc file; the current one is backed up to backups/
  --migrate         apply pending migrations before starting the backend
  -y, --yes         do not ask before replacing the database

down                stop the database container (its data stays in the docker volume)
EOF
}

repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
endpoint="http://localhost:4000/graphql"

command="up"
restore_file=""
migrate=false
assume_yes=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    down) command="down" ;;
    --restore)
      restore_file="${2:?--restore needs a file}"
      shift
      ;;
    --migrate) migrate=true ;;
    -y | --yes) assume_yes=true ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      exit 1
      ;;
  esac
  shift
done

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
fail() {
  printf '\033[1;31mError:\033[0m %s\n' "$*" >&2
  exit 1
}

compose() { docker compose --project-directory "$repo_dir" "$@"; }
db_exec() { compose exec -T db "$@"; }

require_tools() {
  local tool
  for tool in docker pnpm curl; do
    command -v "$tool" >/dev/null || fail "$tool is not installed"
  done
}

backup_database() {
  local backup
  mkdir -p "$repo_dir/backups"
  backup="$repo_dir/backups/expenses-$(date +%Y%m%d-%H%M%S).dump"
  db_exec pg_dump -U root -Fc expenses >"$backup"
  log "Backed up the current database to $backup"
}

restore_database() {
  local answer
  [[ -f "$restore_file" ]] || fail "$restore_file does not exist"
  if [[ "$assume_yes" != true ]]; then
    read -r -p "Replace the local database with $restore_file? [y/N] " answer
    [[ "$answer" == [yY]* ]] || fail "Cancelled"
  fi
  backup_database
  log "Restoring $restore_file"
  db_exec dropdb -U root --if-exists --force expenses
  db_exec createdb -U root expenses
  db_exec pg_restore -U root -d expenses --no-owner --no-acl <"$restore_file"
}

warn_if_empty() {
  local tables
  tables=$(db_exec psql -U root -d expenses -tAc \
    "select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'expenses'")
  if [[ "$tables" == "0" ]]; then
    printf '\033[1;33mWarning:\033[0m the database is empty. pnpm dev creates the tables, but categories only come from\n' >&2
    printf '  migrations that need the legacy tables, so restore a dump with --restore FILE.\n' >&2
  fi
}

prepare_backend() {
  if [[ ! -f "$repo_dir/.env" ]]; then
    log "Creating .env from .env.example"
    cp "$repo_dir/.env.example" "$repo_dir/.env"
  fi
  if [[ ! -d "$repo_dir/node_modules" ]]; then
    log "Installing dependencies"
    pnpm --dir "$repo_dir" install --frozen-lockfile
  fi
  if [[ "$migrate" == true ]]; then
    log "Applying pending migrations"
    (cd "$repo_dir" && NODE_ENV=development npx sequelize-cli db:migrate)
  fi
}

up() {
  require_tools
  if curl -s -o /dev/null --max-time 2 "$endpoint"; then
    fail "something already answers on $endpoint; stop it first"
  fi
  log "Starting Postgres (docker compose service db)"
  compose up -d --wait db
  if [[ -n "$restore_file" ]]; then
    restore_database
  fi
  warn_if_empty
  prepare_backend
  log "Starting the backend on $endpoint (Ctrl+C to stop)"
  cd "$repo_dir"
  exec pnpm dev
}

down() {
  require_tools
  log "Stopping Postgres"
  compose stop db
}

"$command"
