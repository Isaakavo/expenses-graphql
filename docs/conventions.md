# Code conventions

How to add queries, mutations, adapters and MCP tools, which errors to throw, and the code style. The hard rules
are repeated in [`AGENTS.md`](../AGENTS.md).

## Adding a New Query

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
   - A service file holds only its class: validators, converters and error factories that use neither `this` nor
     a repository go in `src/utils/`
6. **Resolver**: Create in `src/resolvers/query/<feature>/<name>.ts`
   - Extract `userId` and `sequelizeClient` from context
   - Delegate to service
7. **Register**: Export from `src/resolvers/query/index.ts`, add to `queries.ts` with `withErrorHandling`
8. **Tests**: Add a spec under `test/src/` mirroring the `src/` path

## Adding a New Mutation

Same layered approach. Mutations live in `src/resolvers/mutation/<feature>/`. Register in `src/resolvers/mutation.ts`.

## Errors the App Relies On

Throw `GraphQLError`s with an `extensions.code`; the app branches on these codes, so do not rename them without an
app PR (see the integration doc):

- `validationError(message, argumentName)` (`utils/validation-error.ts`) → `VALIDATION_ERROR` + `argumentName`,
  which the app maps to a form field.
- `conflictError(message)` (`utils/conflict-error.ts`) → `CONFLICT` (409).
- Domain codes such as `GOAL_NOT_FOUND`, `REIMBURSABLE_GOAL_IN_USE`, `EXCHANGE_RATE_UNAVAILABLE`,
  `SAVINGS_FUND_NOT_FOUND`.
- Auth: `EXPIRED_JWT` (HTTP 401, the app refreshes the token and retries) and `INVALID_JWT` (HTTP 403, a verified
  token without `username`). Any other bad or missing token fails while building the context and returns HTTP 500.

## Adding an MCP Tool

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

## Adapter Patterns

Adapters transform data between layers. Key conventions:

- `adaptSingleRawExpenseDTO(raw)` — Sequelize raw → `ExpenseDTO`
- `adaptRawListExpense(list)` — Maps over list using single adapter
- `adaptExpensesDTOInput(dto)` — `ExpenseDTO` → GraphQL `Expense` type
- `adaptExpensesByCategoryDTO(dtos)` — Flat list → grouped nested structure
- `adaptCategoryDTO(category, subCategory?)` — Handles category/subcategory nesting

The category adapter attaches subcategories as `category.subCategories[]`, so to access a subcategory from an `ExpenseDTO`, use `expense.category.subCategories[0]`.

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
