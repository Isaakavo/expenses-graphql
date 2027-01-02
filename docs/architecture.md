# Architecture

How the backend is built: stack, request flow, models, file layout and the main operations. Rules and checks
are in [`AGENTS.md`](../AGENTS.md).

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

## Request Flow

```
Request → Apollo Server (context: user, sequelizeClient, axiosClient, loaders)
       → Resolver (thin, delegates to service; field resolvers in resolvers/types use loaders)
       → Service (business logic, validation)
       → Repository (Sequelize queries, returns DTOs via adapters)
       → Adapter (transforms raw Sequelize → DTO or GraphQL types)
```

### Key Principle: Schema-First GraphQL

`schema.graphql` (repository root) is the source of truth. After modifying it, run `pnpm codegen` to regenerate `src/generated/graphql.ts`. Never edit generated files directly.

## Core Models and Relationships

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
├── service/                    # Business logic, one service class per file and nothing else
│   ├── expenses-service.ts     # Expense CRUD + grouped queries
│   ├── goal-service.ts         # Goals, reimbursable events, reimbursements
│   ├── recurrence-service.ts   # Recurring series (create, edit/delete from an occurrence)
│   ├── savings-service.ts      # Savings funds and ledger movements
│   ├── bank-connection-service.ts # Connect, map, import start and disconnect
│   ├── bank-sync-service.ts    # syncBankNow and syncBankIfStale: lease, budget, windows, upsert
│   ├── bank-inbox-service.ts   # Inbox, suggestions, card-payment pairs, ignore and restore
│   ├── bank-confirm-service.ts # Create expense or payment from inbox, income, refund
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
│   │   ├── bank/               # bank-connection, bank-inbox, bank-inbox-count, bank-transaction
│   │   └── login/              # login resolver (checks the JWT only)
│   ├── mutation/               # One file per mutation, organized by feature
│   │   └── bank/               # connect, map, import start, disconnect, sync, ignore, restore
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
│   │   ├── savings-tools.ts    # funds, ledger, movements, transfers, reconcile
│   │   └── bank-tools.ts       # connection status, inbox count, review list
│   └── utils.ts                # textResponse, errorResponse helpers
├── clients/
│   ├── banxico/
│   │   ├── udi-client.ts       # External API for UDI investment values
│   │   └── fx-client.ts        # Banxico FIX series SF43718 (MXN per USD), parsing and range chunking
│   ├── bank/                   # Provider-neutral bank interface, types, dates and factory
│   └── simplefin/              # SimpleFIN adapter: claim, redirects, account fetch, parse
├── scripts/
│   └── backfill-exchange-rates.ts # pnpm rates:backfill --from YYYY-MM-DD [--to YYYY-MM-DD]
└── utils/
    ├── resolver-wrapper.ts     # withErrorHandling HOF for resolvers
    ├── date-utils.ts           # Fortnight calculation, date helpers
    ├── decimal.ts              # BigInt fixed-point parse/round-half-up/convert for foreign amounts and rates
    ├── secret-box.ts           # AES-256-GCM seal/open for the bank provider credential
    ├── bank-*.ts               # Bank inbox classification, pairs and periods, sync windows, errors, account kinds
    ├── validation-error.ts     # validationError(message, argumentName) -> VALIDATION_ERROR GraphQLError
    ├── conflict-error.ts       # conflictError(message) -> CONFLICT GraphQLError
    ├── split-expense.ts, split-installments.ts # Exact cent splits (split expenses, series totals)
    ├── recurrence-utils.ts     # Series dates
    ├── series-template.ts      # Series amounts, templates and version checks for RecurrenceService
    ├── savings-ledger.ts       # Fund balance math
    ├── savings-fund.ts         # Savings validators, converters and error codes for SavingsService
    ├── expense-validation.ts   # Amount, comment and repetition validators for expenses
    ├── goal-validation.ts      # Goal amount validator and GOAL_NOT_FOUND
    ├── business-days.ts        # Day shifts and last business day for exchange rates
    ├── currency-conversion.ts  # Converts amounts with rates resolved through ExchangeRateService
    ├── iso-date.ts             # yyyy-MM-dd validation and isoDay
    ├── input-validation.ts     # Shared limits (amount, name, comment) and name/comment normalizers
    ├── card-errors.ts           # GraphQL errors of the card services
    ├── card-validation.ts       # Card input validators and converters
    ├── calculate-total.ts      # Sum utilities
    ├── case-converter.ts       # Snake_case ↔ camelCase (for raw SQL results)
    ├── expenses-utils.ts       # Expense-specific helpers
    └── sequilize-utils.ts      # Sequelize query helpers
```

Outside `src/`: `schema.graphql` (source of truth), `migrations/` (`.cjs`), `seeders/`, `config/`, `test/`
(mirrors `src/`) and `docs/specs/` (design notes).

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
