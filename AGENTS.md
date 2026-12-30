# AGENTS.md — expenses-graphql

Instructions for AI coding agents (Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI and others). This is the
single source: `CLAUDE.md` imports it and `.gemini/settings.json` points Gemini CLI at it, so edit only this file.
It holds the rules for every change; the details live in `docs/`, read on demand.

Schema-first GraphQL API (Apollo Server, TypeScript ESM, Sequelize on PostgreSQL 16) deployed on Fly.io. Its only
client is the Kotlin Multiplatform app in `Isaakavo/expenses-multiplatform`.

## Read before you start

| Before you… | Read |
|---|---|
| Change the schema, an error code, a response format, auth or the release order | the app's [`docs/INTEGRATION.md`](https://github.com/Isaakavo/expenses-multiplatform/blob/main/docs/INTEGRATION.md) |
| Learn what the product does, or propose or plan a feature | the app's [`docs/PRODUCT.md`](https://github.com/Isaakavo/expenses-multiplatform/blob/main/docs/PRODUCT.md) (capabilities, limits, planned work) |
| Look for where something lives, or touch models, loaders or resolvers | [`docs/architecture.md`](docs/architecture.md) |
| Add a query, mutation, adapter, MCP tool or error | [`docs/conventions.md`](docs/conventions.md) |
| Create a migration, touch a model, run anything against a database or back up production | [`docs/database.md`](docs/database.md) |
| Write tests, or deploy | [`docs/testing-and-deploy.md`](docs/testing-and-deploy.md) |
| Verify a change before it merges or deploys (or run the `backend-verifier` agent) | [`docs/verification.md`](docs/verification.md) |
| Add or edit a migration (run the `migration-rehearser` agent) | [`.claude/agents/migration-rehearser.md`](.claude/agents/migration-rehearser.md) |
| Work on a larger feature with a design note | [`docs/specs/`](docs/specs/) |

## Checks (same as CI)

**A runnable backend comes first; CI runs the tests.** When a change is ready, build it, push it and have it
running so the human can try it from the app. Do not run Vitest or coverage locally unless the human asks for it,
or CI failed and you are fixing it (then run only what failed). Tests are still written with the change, and the
migration rehearsal stays mandatory.

`.github/workflows/ci.yml` runs these on every PR to `master`:

```bash
pnpm build          # codegen + tsc
pnpm lint           # must report 0 problems
pnpm vitest run     # Postgres specs run only with CURRENCY_MIGRATION_TEST_URL set
```

Local setup: `docker compose up db -d`, `cp .env.example .env`, `pnpm install`,
`pnpm migrate`, `pnpm dev` (port 4000), or `scripts/start-local.sh` for the database and backend in one step.

## Hard rules

Reviewers report each of these as blocking.

- **No `any`**, in `src/` or tests. Use real types, `unknown` plus narrowing, generics, `Pick`/`Partial` of existing
  DTOs, or `vi.mocked(...)`. No `eslint-disable` to get around it.
- **No slop comments.** Clear names and small functions instead. Comment only a non-obvious why (a quirk, a
  workaround, an ordering constraint, an external limit), in one line. Never restate the code, narrate steps,
  describe the change ("now", "fixed", "added") or write a JSDoc that repeats the signature.
- **Lint passes** with 0 problems.
- **Every new or edited migration is rehearsed** by the `migration-rehearser` agent and reaches 90 % or more
  before it merges.
- **No `console.log`**: use `logger` from `src/logger.ts`.
- **No duplicated helpers.** Before adding a helper or constant, search `src/utils/` for one that already does it.
  When the same helper or constant appears in more than one file, move it to one shared file in `src/utils/` and
  import it everywhere. Service files hold only their class.
- **ESM imports end in `.js`**, also for `.ts` files.
- **No `for` loops or `Array.from()`**: use `.map()`, `.reduce()`, `.filter()`, spread.
- **`sequelize.sync()` runs only outside production.** Keep the `NODE_ENV !== 'production'` guard in
  `src/database/sync-database.ts` and never call `sync()` anywhere else; production changes its schema only through
  `migrations/`.
- **Layers**: thin resolvers → services → repositories → adapters. Every repository query is scoped by `userId`.
- **Stacked PRs always form a GitHub stack** (native stacked PRs, shown in the PR header), never only a list of
  links in the bodies. Use `gh stack` (`gh extension install github/gh-stack`; `init`, `add`, `submit`, or `link` for
  existing PRs). Where the extension is not available, base each PR on the one below and create the stack with
  `gh api -X POST repos/{owner}/{repo}/stacks --input -` and `{"pull_requests":[bottom, ..., top]}`.

## Never break

- `schema.graphql` (repository root) is the source of truth; run `pnpm codegen` after changing it and never edit
  `src/generated/`.
- Money leaves the API as `formatCurrency()` strings (`$1,234.56`) and percentages multiplied by 100; the app
  parses both.
- Error codes in `extensions.code` (`VALIDATION_ERROR` + `argumentName`, `GOAL_NOT_FOUND`, …) are read by the app.
  Rename one only together with an app PR.
- Production schema changes only through `migrations/`. Legacy tables keep old types (`expenses.user_id` is
  `varchar`), so test migrations against fixtures with production types.
- `pnpm mcp` reads and writes data and runs `sequelize.sync()` unless `NODE_ENV=production`: never point it at the
  production database without that variable.
- Merging to `master` does not deploy; the **Fly Deploy** workflow is manual. Deploy the backend before releasing
  an app version that needs it.

## PRs

- A PR that adds, removes or changes a capability the app exposes also updates the app's `docs/PRODUCT.md` (in the
  app PR, or a docs PR there when no app change is needed).
- One topic per PR, title and description in English. Changes the app needs go in a separate PR in
  `expenses-multiplatform`, linked from this one.
