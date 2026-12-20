# Database

Local Postgres, environment variables, Sequelize configuration and migrations.

## Local Development

Docker Compose provides PostgreSQL 16:
```
Host: 127.0.0.1 | Port: 5432 | User: root | Password: admin | DB: expenses
```

Environment variables in `.env` (create it by hand, there is no `.env.example`):
```
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=root
DB_PASSWORD=admin
DB_NAME=expenses
```

Production uses `DATABASE_URL` (Fly.io).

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
