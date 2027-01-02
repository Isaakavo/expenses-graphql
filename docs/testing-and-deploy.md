# Testing and deployment

## Testing

```bash
pnpm test              # Watch mode
pnpm vitest run        # Single run
pnpm vitest run --coverage   # What CI runs; writes coverage/ (gitignored)
```

- Vitest with global imports (`describe`, `it`, `expect` available without import)
- Path alias `@/` maps to `src/`
- Specs live in `test/src/`, mirroring `src/` (`*.spec.ts`)
- `vitest.config.ts` pins `TZ=UTC`, the time zone of CI and Fly, so date specs pass on any machine.
- `test/src/database/*-migration.spec.ts` and `*-postgres.spec.ts` run against a real Postgres and are skipped unless
  `CURRENCY_MIGRATION_TEST_URL` is set (CI sets it with a `postgres:16` service). Every new migration gets one. Name its database with
  `uniqueDbName()` from `test/src/repository/postgres-test-db.ts`, so parallel runs on one server never collide.
- CI posts the coverage of `src/` (minus `src/generated/`) as a PR comment, and `pnpm vitest run --coverage` fails
  below 100% lines, statements, branches or functions (`vitest.config.ts`). Every new line and branch comes with a
  test. Run it with `CURRENCY_MIGRATION_TEST_URL` set: without it the Postgres specs skip and coverage drops.
- Migration fixtures must mirror the production column types: legacy tables predate the migrations and
  `expenses.user_id` is `varchar(255)` in production while newer tables use `uuid`.

## Deployment

- **Production**: Fly.io, deployed manually with the **Fly Deploy** workflow (`workflow_dispatch`, `master` only).
  Merging to `master` does not deploy.
- Migrations run as the Fly `release_command` before the new version starts. Production never runs
  `sequelize.sync()`; the schema there changes only through `migrations/`.
- Deploy the backend before releasing an app version that uses its new fields.
- Bank sync needs the Fly secret `BANK_SECRET_KEY` (32 bytes, Base64, e.g. `openssl rand -base64 32`) before a version that connects can seal the access URL. Keep it: a new key cannot open the stored credentials, so every connection would have to disconnect and connect again.
- The server listens on port 3000 in production (Fly `internal_port`) and 4000 elsewhere.
- **Docker dev**: `docker compose up` spins up both PostgreSQL and the API
- **Dockerfile.dev**: Node slim image with pnpm, exposes port 4000
