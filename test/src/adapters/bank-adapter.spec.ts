import {
  adaptBankAccount,
  adaptBankConnection,
  adaptBankSyncResult,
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
