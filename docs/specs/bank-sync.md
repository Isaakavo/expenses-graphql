# Bank sync

Status: design for bank import. Tables, connection GraphQL, the sync engine, `syncBankIfStale`, the review inbox, match confirmation and create-from-inbox ship in stacked PRs.

The backend talks to a bank provider interface. SimpleFIN Bridge is the first adapter. Later sync, inbox and connection code depend on the shared types and `getBankProvider()`, not on SimpleFIN request details. Adding another provider means a new adapter plus a factory registration.

The app backend pulls US account activity from the configured provider when the app opens and the last successful sync is older than 24 hours, and when the user taps Sync now. Movements land in a review inbox grouped by pay period. Each one is linked to an existing expense, card payment or income only after the user confirms, or recorded with the forms that already exist. The only automatic money change is a confirmed pending expense whose posted amount differs. The provider credential stays on the backend, encrypted. It never goes to GraphQL or logs. The app does not move money.

## Provider boundary

Callers outside `src/clients/simplefin/` import from `src/clients/bank/`:

- Normalized accounts, transactions, errors, civil dates and signed cents.
- `BankProvider`: `connect`, `fetchAccounts` and `planWindows`.
- `getBankProvider()`, which returns the adapter named by `BANK_PROVIDER` (SimpleFIN when unset).
- `planWindows` splits a civil-date range. The end is exclusive, so a sync that should include today passes tomorrow in `America/Los_Angeles`.

Connection stays provider-specific at the edge. SimpleFIN connect takes a setup token and returns an opaque credential. A later provider can add another connect shape without changing account fetch or the inbox.

SimpleFIN protocol details stay in `src/clients/simplefin/`: setup-token claim, host allowlist, redirects, `pending=1`, `version=2`, `balances-only`, 402/403 mapping and `errlist` sanitizing. The adapter maps those results onto the shared types and failure codes `PAYMENT_REQUIRED`, `ACCESS_REVOKED`, `SETUP_TOKEN_REJECTED`, `INVALID_CONNECT` and `REQUEST_FAILED`.

## Accounts in this version

Bank of America debit and the Wells Fargo, Bank of America and Chase credit cards already in the app, in USD. American Express savings stays out. No savings account is connected, and Savings does not show a bank balance.

## Product rules

- Linking never happens without confirmation. "Add" stays blocked while a suggestion is showing.
- Daily sync runs only when the app calls `syncBankIfStale`. Widgets and other API calls do not start a sync.
- The user picks the import start date and can change it. A date before the first pay period is allowed, with a warning.
- Each imported card payment asks which pay period it pays.
- A paycheck is shown in the inbox and waits. If that period already has an income, confirming proposes updating that amount. If not, confirming proposes creating the income. The period currency is never changed on its own.
- A USD paycheck on an MXN period is not recorded until the user converts it with the Banxico FIX for that date, or, only when no period covers the date, creates the income in USD.
- A card refund, after confirmation, subtracts its amount from the original expense and appends the refund amount and date to the comment.
- A transfer to savings is ignored unless it matches a SAVINGS expense already recorded. That expense already moves the fund, so no second savings movement is created.
- A card payment seen on both the debit account and the card is paired only when the absolute amounts match to the cent and the dates are at most 3 days apart. One side alone stays in the inbox until the other side arrives or the user records that side.
- Dates are civil days in `America/Los_Angeles`.

## SimpleFIN

- At most 20 `/accounts` requests per `America/Los_Angeles` day. The Bridge expects about 24 and disables the token if the app goes far past that.
- One `GET /accounts` returns every account. A request covers at most 90 days. Sync windows are 85 days and overlap the previous `synced_through` by 5 days.
- The setup token is Base64 of a claim URL. `POST` to that URL once returns the access URL, which contains credentials.
- `GET /accounts` uses HTTP Basic Auth. `start-date` and `end-date` are Unix seconds. `end-date` is exclusive. `pending=1` and `version=2` are required. `balances-only=1` lists accounts without transactions.
- Redirects are followed, at most 3. After every redirect the URL must still be `https` on `bridge.simplefin.org` or `beta-bridge.simplefin.org`.
- `errlist` messages are shown only after sanitizing: strip URLs, scheme-less Bridge hosts, `user:password@` credentials and `token@host`, collapse whitespace, keep 200 characters. The error `code` is sanitized and capped the same way.
- `/accounts` 402 means payment required. `/accounts` 403 means the access was revoked. A claim 403 means the setup token is missing or already used.
- A pending transaction may have `posted = 0`. The civil date uses `transacted_at` when it is present and positive, otherwise `posted` when it is positive, otherwise the inbox asks for a date.
- Amounts are decimal strings matching `^[+-]?(\d+(\.\d*)?|\.\d+)$`. A transaction or account with any other amount is skipped. Positive means money entered the account. Matching uses cents. An absolute redirect on the same host keeps the access URL credentials.
- A transaction id is unique within its account.

## Data, added in the migration PR

`user_id` is `varchar(255)`, same as `expenses` and `card_payments`. Every query is scoped by `userId`.

- `bank_connections`: sealed provider credential, `key_version`, `import_start_date`, status (`ACTIVE`, `NEEDS_ATTENTION`, `REVOKED`, `PAYMENT_REQUIRED`), `synced_through`, `history_delivered_from`, `last_synced_at`, sanitized `last_errors`, `sync_lease_until`, `sync_continuation_until`.
- `bank_sync_requests`: each provider account fetch, with kind `DAILY`, `MANUAL` or `BACKFILL`.
- `bank_accounts`: provider account mapped to one debit or credit card. No savings fund mapping in this version.
- `bank_transactions`: signed cents, currency, description, civil date, pending flag, status, suggestion, optional pair, and at most one link to an expense, card payment or income. Unique on account plus provider transaction id.

## Sync

`syncBankNow` ships with the sync PR. `syncBankIfStale` is present and returns the same `BankSyncResult`. It does nothing, spends no quota, and returns the current connection when the connection is `REVOKED` or `PAYMENT_REQUIRED`, `lastSyncedAt` is newer than 24 hours, the last `DAILY` request is newer than 24 hours, or another sync holds the lease. The last `DAILY` check keeps an incomplete or failed daily run from fetching again on every app open, because `lastSyncedAt` is written only when a run completes. `moreRemaining` is false on that no-op unless a continuation is already in progress. A run that set `sync_continuation_until` may continue even though `lastSyncedAt` or the last `DAILY` request is inside the 24-hour window. A finished sync does not restart inside 24 hours. A missing connection still returns `BANK_NOT_CONNECTED`. Daily fetches record kind `DAILY`, then `BACKFILL` for later windows and continuations. The 30-minute manual gap and the 15-a-day manual cap do not apply. The daily 20-request budget still applies.

The lease is a conditional update of `sync_lease_until` to 30 seconds ahead when it is null or expired. If no row updates, `syncBankNow` returns `BANK_SYNC_IN_PROGRESS` and `syncBankIfStale` returns the current connection. Each provider request renews the lease from the current clock. The lease is cleared when the call finishes.

One GraphQL call makes at most two account fetches and at most 20 seconds of work, then returns `moreRemaining` when windows remain. The window starts at `max(import_start_date, synced_through - 5 days)` and ends tomorrow in `America/Los_Angeles`, exclusive. `planWindows` splits that range into 85-day slices, oldest first. After a slice completes, `synced_through` advances to that slice end. It does not advance when the fetch has a general or connection error, or when an `act.*` error skipped a mapped import-enabled account.

`bank_sync_requests` records every `/accounts` fetch, including balances-only and the connect listing. The setup-token claim is not recorded. The daily budget is 20 fetches per civil day in `America/Los_Angeles`. A new manual sync needs 30 minutes since the previous manual sync and at most 15 manual syncs that day. A continuation that only finishes remaining windows after `moreRemaining` is not a new manual sync and is not blocked by the 30-minute rule. That continuation is allowed only while `sync_continuation_until` is still in the future; the marker lasts five minutes and a partial run does not clear `last_synced_at`. It still spends the daily request budget. Over either cap the call returns `BANK_SYNC_RATE_LIMITED`.

Outside `NODE_ENV=production`, real provider calls run only when `BANK_SYNC_ALLOW_REAL=true`. Otherwise `syncBankNow` and `syncBankIfStale` return `BANK_SYNC_UNAVAILABLE` and spend no quota. A missing or invalid `BANK_SECRET_KEY` is also `BANK_SYNC_UNAVAILABLE`.

A stored row copies `card_id` from the mapped account. If the connection is gone when the sync finishes, the call returns `BANK_NOT_CONNECTED`. If it is no longer live, the call returns `BANK_CONNECTION_REVOKED`. A posted transaction updates the pending row with the same id, or the single pending row on that account with the same amount and normalized description in the last 7 days. A confirmed expense whose posted amount changed is updated in the same database transaction. The posted amount must match the currency of the amount being updated. The inbox badge is `UPDATED` when a confirmed expense row is posted and `amount_cents` differs from `confirmed_amount_cents`. If the new amount fails expense validation, the expense stays and the inbox row returns to review with the new amount. A pending row that was still `TO_REVIEW` and no longer arrives becomes `REMOVED`.

Run errors: `/accounts` 403 sets `REVOKED`. 402 sets `PAYMENT_REQUIRED`. `con.*` sets `NEEDS_ATTENTION` so the user can sign in again in the Bridge. `act.*` leaves a warning on that account and the other accounts continue. `gen.auth` sets `REVOKED`. `gen.api` is logged without the access URL and sets `NEEDS_ATTENTION`.

## GraphQL

`bankConnection`, `connectSimplefin`, `updateBankImportStart`, `updateBankAccount` and `disconnectBank` ship with the connection PR. `syncBankNow` and `BankSyncResult` ship with the sync PR. `syncBankIfStale` is present.

The inbox PR adds `bankInbox(status, periodId, kind)` and `bankInboxCount`. Only rows of the current user's live connection on mapped accounts with `importEnabled` appear. Amounts use `formatCurrency()` strings. Dates are `yyyy-MM-dd`. `periodLabel` is the existing period range, or `Periodo nuevo` plus the projected 14-day range. Reading does not create a period. A date before the first period projects `start = date` and `end = min(periodEnd(date), first.from - 1 day)` and sets `startsBeforeFirstPeriod`. When `status` is omitted, the query returns `TO_REVIEW` and `NEEDS_DATE`. `bankInboxCount` counts those review rows. `bankTransaction(id)` returns one row of any status under the same rules, or `BANK_TRANSACTION_NOT_FOUND`; the app's movement detail reads it instead of combining the inbox of every status.

Suggested kind uses the normalized description. Suggested category is the category of the last expense with the same normalized description, otherwise the most frequent category among expenses whose normalized description shares the first two words. A debit outflow and a credit inflow whose absolute amounts match to the cent and whose dates are at most 3 days apart share one `pairId`. One side alone stays `TO_REVIEW`. Pairing does not confirm a card payment. Inbox reads compute the kind in memory, take the category stored by the last persist instead of reading the expense history, and do not write or mint a `pairId`. An expense created after a sync changes the category suggestion at the next persist. Sync, ignore and restore persist suggestions and recompute pairs for `TO_REVIEW` rows in a transaction. Other statuses keep their stored `pairId`.

`ignoreBankTransaction` moves a `TO_REVIEW` or `NEEDS_DATE` row to `IGNORED`. `restoreBankTransaction` returns an ignored row to `TO_REVIEW` or `NEEDS_DATE` with the posted-date rule. Linked or imported rows are not changed by these mutations.

The match PR stores suggestions on `matchExpenseId`, `matchCardPaymentId` and `matchIncomeId`. A suggestion is not a confirmed link. The inbox does not expose match confidence. Matching is a pure function over cents in the bank row's currency: use `originalTotal` when `originalCurrency` matches that currency, otherwise use `total` only when the expense currency matches. An expense matches the same card, that amount, and a date from 3 days before to 5 days after the bank date, including installment rows, when no other live link exists. A recorded card payment matches the same card, the same amount and a date within 3 days. A debit card-payment row matches a payment on a credit card, and when that debit row has a credit mate the payment card is the mate's card. Payroll matches the income of the pay period for that date and does not compare amounts. A refund matches a credit-card expense whose bank-currency amount is at least the refund and whose date is on or before the refund, up to 60 days earlier; the closest date wins, including an expense already linked to its own bank row. A savings transfer matches a `SAVINGS` expense with the same bank-currency amount, including `originalTotal`, and a date within 3 days. Dismissed candidates in `dismissed_matches` are skipped. Sync, ignore, restore, confirm, dismiss and unlink persist the suggestion. Inbox reads return the stored suggestion and do not write.

`confirmBankMatch` takes exactly one of `expenseId` or `cardPaymentId`, links that existing record of the same user, and does not create another expense or payment. It rejects a refund row. A card-payment pair that still has only one live side, or whose two live sides no longer form the pair, cannot be confirmed as a payment. Confirming a complete pair links both sides to the same payment, and that payment belongs to the credit side's card. Confirm and unlink run in one transaction and lock the bank row, and the pair when there is one. `dismissBankMatch` appends the current suggestion to `dismissed_matches`, clears the match columns, and stores the next remaining candidate when one exists. `unlinkBankTransaction` removes a confirmed link, including the other side of a linked pair, and returns the row to review without deleting the expense, payment or income.

Create-from-inbox ships in the last backend PR. `createExpense` with `bankTransactionId` records a new expense on the mapped card and links the row as `IMPORTED` in one transaction that locks the bank row. Concept, amount, date, `categoryId` and `subCategoryId` stay required. A USD expense in an MXN period needs `foreignAmount`. A live match suggestion blocks create until it is dismissed. Confirming a suggested income or refund does not require dismissing it. The card of a bank expense comes from the mapped account.

`recordCardPayment` with `bankTransactionId` requires `periodId`. Create and link run in one transaction that locks the bank row and its pair. A complete pair links both sides to the same payment. One side alone can be recorded as that side. A card without payment tracking returns `CARD_NOT_TRACKED`. `CardPayment.fromBank` is true when a live bank row links to that payment.

`confirmBankIncome` is the only inbox income path. Create and link run in one transaction. `UPDATE_EXISTING` updates the period income to the bank amount when the currencies match. `CREATE` opens or fills a period that has no income, in the bank currency, including a covering period that has no income yet. `CONVERT_TO_PERIOD_CURRENCY` adds `convertedTotal` to the existing MXN income when the period is MXN and the bank sent USD, after checking the Banxico FIX for the movement date. Confirming the same row again does not add twice. A missing FIX returns `EXCHANGE_RATE_UNAVAILABLE` and records nothing. An MXN period without conversion returns `VALIDATION_ERROR` on `currency`. The period currency is never changed.

`confirmBankRefund` requires a credit-card inflow whose suggested kind is a refund, the same credit card, and an expense dated on or before the refund and at most 60 days earlier. It subtracts the refund from the expense. The refund currency must match the currency of the amount being reduced. When the expense has `foreignAmount`, that amount is reduced and the total is recalculated. The comment gains `Devolución $X el YYYY-MM-DD`, trimming earlier text if the comment would pass 255 characters. A refund larger than the expense returns `VALIDATION_ERROR` on `amount` and leaves the expense unchanged. The refund row is imported without a second live `expense_id`, because one live expense link stays unique. A confirmed refund cannot be unlinked, and confirming it again leaves the expense unchanged.

Deleting a bank-linked expense, card payment or income sets the bank row to `IGNORED` and clears the link. Restore still returns an ignored row to review.

`connectSimplefin` is the SimpleFIN connect edge. Sync and inbox call `getBankProvider()`.

`bankTransactionId` is on `CreateExpenseInput` and `RecordCardPaymentInput`. `CreateIncomeInput` and `AddSavingsMovementInput` stay unchanged. Income confirmation goes through `confirmBankIncome`.

MCP in the inbox PR is read-only: `get-bank-connection`, `bank-inbox-count` and `list-bank-inbox`. No MCP tool confirms, syncs, ignores or restores. Confirming and syncing stay in the app.

## First PR

- This spec
- `src/utils/secret-box.ts`: AES-256-GCM, key `BANK_SECRET_KEY`
- `src/clients/bank/`: provider interface, normalized types, civil dates and factory
- `src/clients/simplefin/`: SimpleFIN adapter, URL checks, redirects, claim, account fetch, parsing, sanitizing and 85-day windows
