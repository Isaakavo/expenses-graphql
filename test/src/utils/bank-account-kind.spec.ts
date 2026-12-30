import { bankAccountKind, isSupportedBankCurrency } from '../../../src/utils/bank-account-kind.js';

describe('bankAccountKind', () => {
  it.each([
    ['Adv Plus Checking', 'debit'],
    ['Débito BofA', 'debit'],
    ['Customized Cash Rewards Visa', 'credit'],
    ['Chase Credit Card', 'credit'],
    ['Debit Card', 'debit'],
    ['AMEX Savings', 'savings'],
    ['Ahorro', 'savings'],
    ['Way2Save', 'savings'],
    ['Freedom Unlimited', 'credit'],
    ['Sapphire Preferred', 'credit'],
    ['Active Cash', 'credit'],
    ['Advantage Plus', 'unknown'],
  ] as const)('classifies %s as %s', (name, kind) => {
    expect(bankAccountKind(name)).toBe(kind);
  });

  it('accepts only USD', () => {
    expect(isSupportedBankCurrency('USD')).toBe(true);
    expect(isSupportedBankCurrency(' USD ')).toBe(true);
    expect(isSupportedBankCurrency('MXN')).toBe(false);
  });
});
