import {
  adaptBankAccount,
  adaptBankConnection,
  adaptBankSyncResult,
  adaptBankTransaction,
} from '../../../src/adapters/bank-adapter.js';
import { unixAtBankMidnight } from '../../../src/clients/bank/dates.js';
import { BankAccount } from '../../../src/models/bank-account.js';
import { BankConnection } from '../../../src/models/bank-connection.js';

const account = (overrides: Partial<BankAccount> = {}): BankAccount =>
  ({
    id: 'acct-1',
    name: 'Checking',
    currency: 'USD',
    cardId: null,
    balanceCents: '125050',
    balanceAt: new Date(unixAtBankMidnight('2026-12-01') * 1000),
    importEnabled: true,
    ...overrides,
  }) as BankAccount;

describe('bank adapter', () => {
  it('formats a balance and a Los Angeles civil date', () => {
    expect(adaptBankAccount(account())).toEqual({
      id: 'acct-1',
      name: 'Checking',
      currency: 'USD',
      cardId: null,
      balance: '$1,250.50',
      balanceAt: '2026-12-01',
      importEnabled: true,
    });
  });

  it('keeps a missing balance and formats a negative one', () => {
    expect(adaptBankAccount(account({ balanceCents: null, balanceAt: null }))).toMatchObject({
      balance: null,
      balanceAt: null,
    });
    expect(adaptBankAccount(account({ balanceCents: '-250' })).balance).toBe('-$2.50');
  });

  it('returns connection fields without a credential', () => {
    const connection = {
      status: 'ACTIVE',
      importStartDate: '2026-12-01',
      syncedThrough: null,
      historyDeliveredFrom: null,
      lastSyncedAt: null,
      lastErrors: '["sign in again"]',
      credentialCiphertext: 'secret-cipher',
    } as BankConnection;

    expect(adaptBankConnection(connection, [account()])).toEqual({
      status: 'ACTIVE',
      importStartDate: '2026-12-01',
      syncedThrough: null,
      historyDeliveredFrom: null,
      lastSyncedAt: null,
      lastErrors: ['sign in again'],
      accounts: [adaptBankAccount(account())],
    });
  });

  it('formats an inbox row and returns stored match ids', () => {
    expect(
      adaptBankTransaction({
        id: 'txn-1',
        accountId: 'acct-1',
        cardId: 'card-1',
        amountCents: '-1250',
        currency: 'USD',
        description: 'Coffee Shop',
        postedOn: '2026-12-10',
        pending: false,
        status: 'TO_REVIEW',
        suggestedKind: 'EXPENSE',
        suggestedCategoryId: null,
        suggestedSubcategoryId: null,
        pairId: null,
        pairedTransactionId: null,
        matchExpenseId: null,
        matchCardPaymentId: null,
        matchIncomeId: null,
        periodId: 'period-1',
        periodLabel: '2026-12-01 - 2026-12-14',
        periodWillBeCreated: false,
        startsBeforeFirstPeriod: false,
        badge: null,
      })
    ).toMatchObject({
      amount: '-$12.50',
      matchExpenseId: null,
      matchCardPaymentId: null,
      matchIncomeId: null,
      badge: null,
    });
  });

  it('keeps a disconnected row with a null account and card', () => {
    expect(
      adaptBankTransaction({
        id: 'kept-1',
        accountId: null,
        cardId: null,
        amountCents: '-400',
        currency: 'USD',
        description: 'Kept',
        postedOn: '2026-12-10',
        pending: false,
        status: 'LINKED',
        suggestedKind: 'EXPENSE',
        suggestedCategoryId: null,
        suggestedSubcategoryId: null,
        pairId: null,
        pairedTransactionId: null,
        matchExpenseId: null,
        matchCardPaymentId: null,
        matchIncomeId: null,
        periodId: null,
        periodLabel: '',
        periodWillBeCreated: false,
        startsBeforeFirstPeriod: false,
        badge: null,
      })
    ).toMatchObject({
      id: 'kept-1',
      accountId: null,
      cardId: null,
    });
  });

  it('wraps the connection in a sync result', () => {
    const connection = {
      status: 'ACTIVE',
      importStartDate: '2026-12-01',
      syncedThrough: '2026-12-31',
      historyDeliveredFrom: null,
      lastSyncedAt: null,
      lastErrors: null,
    } as BankConnection;
    expect(adaptBankSyncResult(connection, [account()], true)).toEqual({
      connection: adaptBankConnection(connection, [account()]),
      moreRemaining: true,
    });
  });
});
