# Agent Context — expenses-graphql

Instructions for AI coding agents (Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI and others) working on
the expenses-graphql backend. This is the single source: `CLAUDE.md` imports it and `.gemini/settings.json` points
Gemini CLI at it, so edit only this file. `README.md` has the human-oriented overview.

The only client is the Kotlin Multiplatform app in `Isaakavo/expenses-multiplatform`. How the two connect
(auth, schema sync, money and percentage formats, error codes, deploy order) is documented in its
[`docs/INTEGRATION.md`](https://github.com/Isaakavo/expenses-multiplatform/blob/main/docs/INTEGRATION.md).
Read it before changing the schema, an error code or a response format.

## Checks (same as CI)

`.github/workflows/ci.yml` runs these on every PR to `master`; run them before asking for review:

```bash
pnpm build          # codegen + tsc
pnpm lint           # must report 0 problems
pnpm vitest run     # unit tests; Postgres specs need CURRENCY_MIGRATION_TEST_URL (see Testing)
```

## Quick Start

```bash
# 1. Start the database
docker compose up db -d

# 2. Install dependencies
pnpm install

# 3. Run migrations and seeds
pnpm migrate && pnpm seeds

# 4. Start dev server
pnpm dev          # port 4000
# or
pnpm watch        # codegen + tsc + nodemon (concurrent)

# 5. GraphQL Playground
open http://localhost:4000/graphql
```

## Tech Stack

| Layer           | Technology                                    |
|-----------------|-----------------------------------------------|
| Runtime         | Node from `.nvmrc` (ESM, `.js` extensions required) |
| Language        | TypeScript 5.3+                               |
| API             | Apollo Server 5, GraphQL 16, DataLoader       |
| ORM             | Sequelize 6 (PostgreSQL 16)                   |
| Auth            | JWT via `x-session-key` header, JWKS          |
| Validation      | Zod (MCP tools)                               |
| Logging         | Winston (never use `console.log`)             |
| Testing         | Vitest (globals enabled, `@/` alias)          |
| Codegen         | `@graphql-codegen/cli` (schema-first)         |
| Package Manager | pnpm                                          |
| Deployment      | Fly.io                                        |

## Architecture

```
Request → Apollo Server (context: user, sequelizeClient, axiosClient, loaders)
       → Resolver (thin, delegates to service; field resolvers in resolvers/types use loaders)
       → Service (business logic, validation)
       → Repository (Sequelize queries, returns DTOs via adapters)
       → Adapter (transforms raw Sequelize → DTO or GraphQL types)
```

### Key Principle: Schema-First GraphQL

`schema.graphql` (repository root) is the source of truth. After modifying it, run `pnpm codegen` to regenerate `src/generated/graphql.ts`. Never edit generated files directly.

## Database

### Local Development

Docker Compose provides PostgreSQL 16:
```
Host: 127.0.0.1 | Port: 5432 | User: root | Password: admin | DB: expenses
```

Environment variables in `.env`:
```
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=root
DB_PASSWORD=admin
DB_NAME=expenses
```

Production uses `DATABASE_URL` (Fly.io).

### Sequelize Configuration

- `config/config.cjs` (wired by `.sequelizerc`) — Sequelize CLI config (migrations, seeds)
- `src/database/client.ts` — Runtime client (reads from `.env`)
- Migrations are in `migrations/` (CommonJS `.cjs` files)
- Model associations defined in `src/models/associations.ts`

### Core Models and Relationships

```
Income ──┐
         ├── Period (biweekly pay periods)
Expense ─┘
  ├── SubCategory → Category (hierarchical, global or per user)
  ├── Card (payment method)
  ├── Goal (optional link; savings goal or reimbursable event)
  ├── SavingsFund (optional, SAVINGS expenses)
  ├── ExpenseRecurrence (series of linked occurrences)
  └── IncomeCategoryAllocation (budget tracking)

Goal ── GoalReimbursement (repayments of a reimbursable event)
     ├── SavingsFund
     └── Card (default card of an event)
SavingsFund ── SavingsMovement (ledger: deposits, withdrawals, transfers)
CategorySettings (percentage allocation per category)
UserSettings (default currency)
ExchangeRate (global Banxico FIX cache, MXN per USD)
InvestmentRecord / InvestmentFeeRecord (UDI investments)
```

## Code Patterns — Follow These Strictly

### Adding a New Query

1. **Schema**: Add type + query to `schema.graphql`
2. **Codegen**: Run `pnpm codegen`
3. **Repository**: Add data access method returning `SomeDTO[]`
   - Use Sequelize typed `findAll`/`findOne` with `include` (prefer over raw SQL)
   - Always scope by `userId`
   - Category queries use `[Op.or]: [{ userId: null }, { userId: this.userId }]`
4. **Adapter**: Transform DTO → GraphQL type
   - Use `.reduce()` with plain objects + `Object.values().map()` for grouping
   - Never use `for` loops or `Array.from()`
   - Use `formatCurrency()` from `income-adapter.ts` for money formatting
5. **Service**: Thin pass-through with date parsing if needed
6. **Resolver**: Create in `src/resolvers/query/<feature>/<name>.ts`
   - Extract `userId` and `sequelizeClient` from context
   - Delegate to service
7. **Register**: Export from `src/resolvers/query/index.ts`, add to `queries.ts` with `withErrorHandling`
8. **Tests**: Add a spec under `test/src/` mirroring the `src/` path

### Adding a New Mutation

Same layered approach. Mutations live in `src/resolvers/mutation/<feature>/`. Register in `src/resolvers/mutation.ts`.

### Errors the App Relies On

Throw `GraphQLError`s with an `extensions.code`; the app branches on these codes, so do not rename them without an
app PR (see the integration doc):

- `validationError(message, argumentName)` (`utils/validation-error.ts`) → `VALIDATION_ERROR` + `argumentName`,
  which the app maps to a form field.
- `conflictError(message)` (`utils/conflict-error.ts`) → `CONFLICT` (409).
- Domain codes such as `GOAL_NOT_FOUND`, `REIMBURSABLE_GOAL_IN_USE`, `EXCHANGE_RATE_UNAVAILABLE`,
  `SAVINGS_FUND_NOT_FOUND`.
- Auth: `EXPIRED_JWT` (HTTP 401, the app refreshes the token and retries) and `INVALID_JWT` (HTTP 403, a verified
  token without `username`). Any other bad or missing token fails while building the context and returns HTTP 500.

### Adding an MCP Tool

MCP tools live in `src/mcp/tools/<domain>-tools.ts`. Each file exports a `register<Domain>Tools(server, userId)` function.

```typescript
server.registerTool(
  'tool-name',
  {
    description: 'What this tool does',
    inputSchema: { param: z.string().describe('Description') },
  },
  async (input) => {
    try {
      const service = new SomeService(userId, sequelizeClient);
      const result = await service.someMethod(input.param);
      return textResponse(adaptedResult);
    } catch (error) {
      return errorResponse(error.message);
    }
  }
);
```

Register new tool files in `src/mcp/server.ts`.

The MCP server runs via `pnpm mcp` and requires `MCP_USER_ID` env var. It uses stdio transport.

### Adapter Patterns

Adapters transform data between layers. Key conventions:

- `adaptSingleRawExpenseDTO(raw)` — Sequelize raw → `ExpenseDTO`
- `adaptRawListExpense(list)` — Maps over list using single adapter
- `adaptExpensesDTOInput(dto)` — `ExpenseDTO` → GraphQL `Expense` type
- `adaptExpensesByCategoryDTO(dtos)` — Flat list → grouped nested structure
- `adaptCategoryDTO(category, subCategory?)` — Handles category/subcategory nesting

The category adapter attaches subcategories as `category.subCategories[]`, so to access a subcategory from an `ExpenseDTO`, use `expense.category.subCategories[0]`.

## File Organization

```
src/
├── index.ts                    # Apollo Server setup, Context interface
├── logger.ts                   # Winston logger instance
├── generated/graphql.ts        # Auto-generated — DO NOT EDIT
├── scalars/date.ts             # Custom Date scalar
├── auth/
│   ├── resolve-user.ts         # JWT → User from request headers
│   └── verify-jwt.ts           # JWKS verification
├── database/
│   ├── client.ts               # Sequelize instance
│   └── sync-database.ts        # Init models + associations; sequelize.sync() outside production only
├── loaders/index.ts            # Per-request DataLoaders (goal expenses/amounts/reimbursements, recurrences, savings)
├── models/                     # Sequelize model definitions
│   ├── associations.ts         # All model relationships
│   ├── expense.ts, income.ts, card.ts, category.ts, sub-category.ts, goal.ts, goal-reimbursement.ts,
│   │   expense-recurrence.ts, savings-fund.ts, savings-movement.ts, user-settings.ts, exchange-rate.ts, ...
│   └── index.ts                # Re-exports
├── dto/                        # TypeScript types for data transfer
│   ├── expense-dto.ts          # ExpenseDTO, GroupedExpensesDTO, etc.
│   └── ...
├── adapters/                   # Data transformation functions
│   ├── expense-adapter.ts      # Raw → DTO, DTO → GraphQL
│   ├── income-adapter.ts       # Also contains adaptExpensesDTOInput, formatCurrency
│   ├── exchange-rate-adapter.ts # ExchangeRateResult → GraphQL ExchangeRate
│   └── ...
├── repository/                 # Data access layer
│   ├── expense-repository.ts   # All expense queries
│   ├── user-settings-repository.ts # user_settings get/upsert by userId
│   ├── exchange-rate-repository.ts # exchange_rates reads and idempotent bulk upsert (global table)
│   ├── foreign-expense-reprice.ts # One UPDATE re-pricing unfixed foreign expenses of all users when newer rates are cached
│   └── ...
├── service/                    # Business logic
│   ├── expenses-service.ts     # Expense CRUD + grouped queries
│   ├── goal-service.ts         # Goals, reimbursable events, reimbursements
│   ├── recurrence-service.ts   # Recurring series (create, edit/delete from an occurrence)
│   ├── savings-service.ts      # Savings funds and ledger movements
│   ├── user-settings-service.ts # Default currency (USD when no row)
│   ├── exchange-rate-service.ts # Banxico FIX cache: lazy gap fill, stale fallback, throttle, backfill
│   └── ...
├── resolvers/
│   ├── index.ts                # Query, Mutation and type resolvers (Goal, Expense, SavingsFund)
│   ├── queries.ts              # All query resolver registrations
│   ├── mutation.ts             # All mutation resolver registrations
│   ├── types/                  # Field resolvers backed by loaders
│   ├── query/                  # One file per query, organized by feature
│   │   ├── expense/            # all-expenses, expense-by-id, expenses-by-category, ...
│   │   ├── income/             # incomes-list, income-by-id, incomes-grouped
│   │   ├── card/               # card-list, card-by-id
│   │   ├── category/           # category-list, category-settings, category-allocation
│   │   ├── composites/         # incomes-with-expenses
│   │   ├── investment/         # all-investment-records, investment-details, udi-value
│   │   ├── period/             # periods-list, period
│   │   ├── settings/           # user-settings
│   │   ├── exchange-rate/      # latest-exchange-rate, exchange-rates
│   │   ├── goal/               # goals-list, goal-by-id
│   │   ├── savings/            # savings-funds, savings-ledger
│   │   └── login/              # login resolver (checks the JWT only)
│   └── mutation/               # One file per mutation, organized by feature
├── mcp/                        # Model Context Protocol server
│   ├── index.ts                # Entry point (requires MCP_USER_ID)
│   ├── server.ts               # Tool registration orchestrator
│   ├── tools/                  # Tool definitions by domain
│   │   ├── expense-tools.ts    # CRUD + expenses-by-category
│   │   ├── income-tools.ts
│   │   ├── category-tools.ts
│   │   ├── card-tools.ts
│   │   ├── period-tools.ts
│   │   ├── exchange-rate-tools.ts # get-exchange-rate
│   │   ├── goal-tools.ts       # list-goals, add-goal-reimbursement
│   │   └── savings-tools.ts    # funds, ledger, movements, transfers, reconcile
│   └── utils.ts                # textResponse, errorResponse helpers
├── clients/
│   └── banxico/
│       ├── udi-client.ts       # External API for UDI investment values
│       └── fx-client.ts        # Banxico FIX series SF43718 (MXN per USD), parsing and range chunking
├── scripts/
│   └── backfill-exchange-rates.ts # pnpm rates:backfill --from YYYY-MM-DD [--to YYYY-MM-DD]
└── utils/
    ├── resolver-wrapper.ts     # withErrorHandling HOF for resolvers
    ├── date-utils.ts           # Fortnight calculation, date helpers
    ├── decimal.ts              # BigInt fixed-point parse/round-half-up/convert for foreign amounts and rates
    ├── validation-error.ts     # validationError(message, argumentName) -> VALIDATION_ERROR GraphQLError
    ├── conflict-error.ts       # conflictError(message) -> CONFLICT GraphQLError
    ├── split-expense.ts, split-installments.ts # Exact cent splits (split expenses, series totals)
    ├── recurrence-utils.ts     # Series dates
    ├── savings-ledger.ts       # Fund balance math
    ├── calculate-total.ts      # Sum utilities
    ├── case-converter.ts       # Snake_case ↔ camelCase (for raw SQL results)
    ├── expenses-utils.ts       # Expense-specific helpers
    └── sequilize-utils.ts      # Sequelize query helpers
```

Outside `src/`: `schema.graphql` (source of truth), `migrations/` (`.cjs`), `seeders/`, `config/`, `test/`
(mirrors `src/`) and `docs/specs/` (design notes).

## Code Style Rules

- **Single quotes**, 2-space indent
- **No `console.log`** — use `logger.info/error/warn` from `src/logger.ts`
- **ESM imports** — always use `.js` extension in import paths
- **No `for` loops** — use `.map()`, `.reduce()`, `.filter()`, `Object.values()`
- **No `Array.from()`** — use spread or `.map()` instead
- **Prefer Sequelize typed queries** over raw SQL for new code
- **Adapters handle transformation** — repositories return raw/DTO data, adapters convert
- **Thin resolvers** — extract context, delegate to service, return adapted result
- **No slop comments (hard rule)** — the code must speak for itself: clear names and small functions instead of comments. Add a comment only when strictly necessary, when the code cannot say it: a non-obvious why (a quirk, a workaround, an ordering constraint, an external limit), in one line. Never write a comment that restates the code or a name, narrates steps, describes the change or its history ("now", "fixed", "added"), explains test data defined nearby, or a JSDoc that repeats the signature. When in doubt, delete it. Reviewers report every slop comment as blocking.
- **No `any` (hard rule)** — not in `src/` and not in tests. Use real types, `unknown` plus narrowing, generics, `Pick`/`Partial` of existing DTOs, or `vi.mocked(...)` for mocks. No `eslint-disable` to get around it. Reviewers report every `any` as blocking.
- **Lint must pass (hard rule)** — run `pnpm lint` before asking for review; it must report 0 problems. CI runs it on every PR.

## Testing

```bash
pnpm test              # Watch mode
pnpm vitest run        # Single run (what CI runs)
```

- Vitest with global imports (`describe`, `it`, `expect` available without import)
- Path alias `@/` maps to `src/`
- Specs live in `test/src/`, mirroring `src/` (`*.spec.ts`)
- `test/src/database/*-migration.spec.ts` and `*-postgres.spec.ts` run against a real Postgres and are skipped unless
  `CURRENCY_MIGRATION_TEST_URL` is set (CI sets it with a `postgres:16` service). Every new migration gets one.
- Migration fixtures must mirror the production column types: legacy tables predate the migrations and
  `expenses.user_id` is `varchar(255)` in production while newer tables use `uuid`.

## Deployment

- **Production**: Fly.io, deployed manually with the **Fly Deploy** workflow (`workflow_dispatch`, `master` only).
  Merging to `master` does not deploy.
- Migrations run as the Fly `release_command` before the new version starts. Production never runs
  `sequelize.sync()`; the schema there changes only through `migrations/`.
- Deploy the backend before releasing an app version that uses its new fields.
- The server listens on port 3000 in production (Fly `internal_port`) and 4000 elsewhere.
- **Docker dev**: `docker compose up` spins up both PostgreSQL and the API
- **Dockerfile.dev**: Node slim image with pnpm, exposes port 4000

## Common Gotchas

1. **Always run `pnpm codegen` after changing `schema.graphql`** — TypeScript types and resolver signatures won't update otherwise.
2. **Category scoping** — Categories can be global (`userId: null`) or user-specific. Always include `[Op.or]: [{ userId: null }, { userId: this.userId }]` in category queries.
3. **SubCategory access from ExpenseDTO** — The category adapter nests the subcategory inside `category.subCategories[0]`, not as a top-level field.
4. **Date handling** — Dates are stored as PostgreSQL timestamps. Use `date-fns`/`date-fns-tz` for formatting. The `formatInTimeZone(date, 'UTC', pattern)` pattern is used throughout.
5. **Currency formatting** — Always use `formatCurrency()` from `income-adapter.ts`. It formats every currency with the en-US pattern (`$1,234.56`), and the app parses that string, so keep the format.
6. **Percentages** — Stored as fractions (0..1) and returned multiplied by 100.
7. **ESM modules** — Import paths must end in `.js` even for `.ts` files. This is a TypeScript + ESM requirement.
8. **Sequelize associations** — Use `as: 'sub_category'` (snake_case) for the SubCategory association on Expense (defined in `models/expense.ts`); the other aliases are in `models/associations.ts`.
9. **MCP server** — Runs as a separate process (`pnpm mcp`), not inside Apollo Server. Requires `MCP_USER_ID` env var to scope all queries to a specific user. It reads and writes data, and outside
   `NODE_ENV=production` it runs `sequelize.sync()` at start: never point it at the production database without that variable.

## GraphQL Schema Highlights

### Key Queries
- `allExpenses` — All user expenses
- `expensesByCategory(input: FilterInput!)` — Expenses grouped by category/subcategory
- `incomesWithExpenses(input: FilterInput!)` — Income + grouped expenses for a period
- `categoryAllocation(input: CategoryAllocationInput!)` — Budget allocation vs actual spending
- `goals` / `goal(id)` — Savings goals and reimbursable events with their expenses
- `savingsFunds` / `savingsLedger(fundId)` — Savings funds and their movements
- `recurringSeries(id)` — A recurring series and its occurrences
- `userSettings`, `latestExchangeRate`, `exchangeRates` — Default currency and Banxico FIX rates

### Key Mutations
- `createExpense/updateExpense/deleteExpense` — Expense CRUD
- `createIncome/updateIncome/deleteIncomeById` — Income CRUD
- `createCard/updateCard/deleteCard` — Payment card management
- `createCategorySetting/updateCategorySetting` — Budget percentage settings
- `createFixedExpense/createSplitExpense` — Recurring series and split expenses
- `updateRecurringExpense/deleteRecurringExpense/updateRecurrence` — Series edits from an occurrence
- `createGoal/updateGoal/closeGoal/deleteGoal`, `add/update/deleteGoalReimbursement` — Goals and events
- `create/update/archive/deleteSavingsFund`, `add/update/deleteSavingsMovement`, `transferSavings` — Savings ledger
- `updateUserSettings` — Default currency
- `createInvestmentRecord` — UDI investment tracking

### FilterInput (most common query input)
```graphql
input FilterInput {
  cardId: ID
  periodId: ID
  startDate: Date
  endDate: Date
  subCategoryIds: [ID!]
  month: String
  year: String
}
```
