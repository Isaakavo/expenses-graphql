# Verifying a backend change

How to check that a change works before it merges or deploys. The `backend-verifier` agent
(`.claude/agents/backend-verifier.md`) follows these steps. Any agent or person can run them by hand.

## 1. Static checks

```bash
pnpm install --frozen-lockfile
pnpm build          # codegen + tsc
pnpm lint           # must report 0 problems
```

Also check the diff against the hard rules in `AGENTS.md`. `git diff master...HEAD -- schema.graphql migrations`
shows whether the API contract or the database schema changed. If either did, read the app's `docs/INTEGRATION.md`.

## 2. Tests against a real Postgres

The `*-postgres.spec.ts` and `*-migration.spec.ts` specs are skipped without a database. Start a throwaway
Postgres 16 and point the specs at it:

```bash
docker run -d --rm --name verify-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:16
CURRENCY_MIGRATION_TEST_URL=postgres://postgres:postgres@localhost:5433/postgres pnpm vitest run
docker stop verify-db
```

The run must report **0 skipped**. If specs were skipped, the database URL was not picked up.

## 3. Prove the new specs catch the bug

For a bug fix, run the new specs against the old code and confirm they fail:

```bash
git stash push -- src && CURRENCY_MIGRATION_TEST_URL=... pnpm vitest run <new spec> ; git stash pop
```

A spec that passes on the old code doesn't cover the bug.

## 4. Concurrency and the connection pool

The Sequelize pool holds 5 connections in production (`src/database/client.ts`). Any code path that holds a
transaction or `withFundLock` and then queries **without** that transaction needs a second connection. Under
load this deadlocks until the acquire timeout, about 60 s.

- Read every query on a path that runs inside a transaction or a lock. Each one must pass `{ transaction }`,
  including service helpers such as `getDefaultCurrency`, exchange rates and counterpart lookups.
- Don't fetch over the network while holding a lock. Resolve exchange rates before taking it.
- Write a Postgres spec with at least 6–12 concurrent calls of the changed operation. Mix reads
  (`getLedger`, `getSummary`, the `savingsFunds { summary }` DataLoader) with writes (expense create, update and
  delete across funds and dates). Assert they finish well under the timeout.

## 5. Savings ledger invariants

When a change touches expenses, goals, reimbursements or savings:

- Compare posted auto interest with a recompute from scratch: delete all auto rows, read the ledger again and
  check the amounts match. Do this after backdated creates, edits, deletes and moves between funds, across
  month and year boundaries.
- Auto interest is posted at most once per fund and month (unique index `(fund_id, period_month) WHERE auto`).
- Money direction: CONTRIBUTION is IN and SPENDING is OUT for every goal kind, reimbursements are IN, and
  INVESTMENTS don't count. Scheduled (future-dated) items stay out of the balance.
- Archived funds reject anything that changes their balance, with `VALIDATION_ERROR`.
- Another user's ids answer `*_NOT_FOUND` or `VALIDATION_ERROR`, never data.

The specs fake "today" with `new SavingsService(userId, db, () => day(today))`. They inject that service into
`ExpensesService` and `GoalService` with `Object.assign`, and use an `ExchangeRateService` whose `fetchRates`
returns `[]`. See `test/src/database/savings-restate-postgres.spec.ts`.

## 6. Rehearse a migration against production data

Every change that adds or edits a migration is rehearsed before it merges, and again before it deploys. The
`migration-rehearser` agent (`.claude/agents/migration-rehearser.md`) runs the rehearsal and gives a safety
percentage: below 90 % the change is fixed and rehearsed again until it reaches 100 %.

The copy of production needs Fly access, so it is made on the owner's machine:

1. Take a backup and keep it: `fly proxy 15432:5432 -a expenses-graphql-db`, then
   `pg_dump -Fc -h localhost -p 15432 -U <user> <db> > backups/<date>-pre-deploy.dump`. The password comes from
   a file the owner provides, never from shell history. Keep `backups/` out of git.
2. Run `scripts/rehearse-migration.sh backups/<file>.dump`. It restores the dump into a throwaway Postgres,
   migrates, undoes and migrates again, and compares row contents and schema.

Never point `pnpm mcp`, `pnpm dev` or the specs at the production database.

## 7. After the deploy

- The **Fly Deploy** run is green, and its `release_command` log shows the migrations that ran.
- The app's main queries answer (sign in on the app and open the changed screens).

## Report

List each check with its result and counts, then the findings by severity (blocking, important, minor), each
with `file:line`, impact, and whether a test reproduced it. End with a confidence from 0 to 100 % that the
change is safe to merge and deploy.
