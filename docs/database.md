# Database

Local Postgres, environment variables, Sequelize configuration and migrations.

## Local Development

Docker Compose provides PostgreSQL 16:
```
Host: 127.0.0.1 | Port: 5432 | User: root | Password: admin | DB: expenses
```

Copy `.env.example` to `.env` (`cp .env.example .env`); its `DB_*` values match the Docker Compose database. The
other variables are optional:

| Variable | Used for |
|---|---|
| `NODE_ENV` | `production` turns off `sequelize.sync()`; anything else runs it at start |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Local Postgres connection (`src/database/client.ts`, `config/config.cjs`) |
| `BMX_TOKEN` | Banxico API token for exchange rates and UDI values |
| `MCP_USER_ID` | User the MCP server (`pnpm mcp`) acts as |
| `CURRENCY_MIGRATION_TEST_URL` | Postgres URL that enables the migration and Postgres specs |
| `BANK_SECRET_KEY` | 32 bytes in Base64 that seal the bank provider credential (`src/utils/secret-box.ts`); without it bank connect and sync return `BANK_SYNC_UNAVAILABLE` |
| `BANK_PROVIDER` | Bank adapter name; `simplefin` when unset |
| `BANK_SYNC_ALLOW_REAL` | `true` lets a non-production server call the real bank provider |

Production uses `DATABASE_URL` (Fly.io).

## Production backup

Only the owner downloads production data, and nobody reads it: it is only restored. The connection details stay out
of this public repository, in a `KEY=VALUE` file of the owner's (or the environment): `PROD_DB_APP` (Fly Postgres
app), `PROD_DB_USER`, `PROD_DB_NAME` and `PROD_DB_PASSWORD_FILE` (the password alone or as a `.pgpass` line). Run

```bash
scripts/backup-prod.sh --config <file>
```

It opens a temporary `fly proxy` (`fly auth login` first), writes a `pg_dump -Fc` to
`backups/prod-<timestamp>.dump` (ignored by git, mode 600) and closes the proxy; `--out` and `--port` change the
file and the local port. The dump is what `scripts/start-local.sh --restore` and the `migration-rehearser` agent
use; when the local `pg_dump` is newer than 16, set `BACKUP_CLIENT_MAJOR=16` or rehearse with
`REHEARSAL_CLIENT_MAJOR` set to its major version. Claude Code runs it through the `/backup-prod` skill, which only
starts when asked.

Apply migrations and seeds locally with `pnpm migrate && pnpm seeds`. `pnpm dev` also runs `sequelize.sync()`
outside production, so a local database can drift from what the migrations produce.

## Sequelize Configuration

- `config/config.cjs` (wired by `.sequelizerc`) — Sequelize CLI config (migrations, seeds)
- `src/database/client.ts` — Runtime client (reads from `.env`)
- Migrations are in `migrations/` (CommonJS `.cjs` files)
- Model associations defined in `src/models/associations.ts`

## Migrations

- One `.cjs` file per change in `migrations/`, named `YYYYMMDDhhmmss-<what>.cjs`; production runs them as the Fly
  `release_command` and never runs `sequelize.sync()`.
- Legacy tables predate the migrations and keep their original types: `expenses.user_id` is `varchar(255)` in
  production while newer tables use `uuid`. Cast when a query or migration mixes them.
- Every migration gets a `test/src/database/<name>-migration.spec.ts` whose fixtures mirror the production column
  types (see [testing-and-deploy.md](testing-and-deploy.md)).
