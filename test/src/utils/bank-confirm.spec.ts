import { GraphQLError } from 'graphql';
import { BankIncomeMode, CurrencyCode } from '../../../src/generated/graphql.js';
import {
  absCents,
  appendRefundComment,
  assertReviewableCreate,
  badgeFor,
  convertedTotalRequired,
  dollarsFromCents,
  hasLiveSuggestion,
  incomeModeFor,
  periodCurrencyMismatch,
  refundNote,
  sameCurrency,
} from '../../../src/utils/bank-confirm.js';
import { BankTransaction } from '../../../src/models/bank-transaction.js';

const argumentOf = (work: () => void): string | undefined => {
  try {
    work();
    return undefined;
  } catch (error) {
    return error instanceof GraphQLError ? String(error.extensions.argumentName) : 'thrown';
  }
};

describe('bank confirm helpers', () => {
  it('derives the updated badge only for a posted confirmed expense whose amount changed', () => {
    expect(
      badgeFor({
        status: 'IMPORTED',
        pending: false,
        expenseId: 'exp-1',
        amountCents: '-1300',
        confirmedAmountCents: '-1250',
      })
    ).toBe('UPDATED');
    expect(
      badgeFor({
        status: 'LINKED',
        pending: true,
        expenseId: 'exp-1',
        amountCents: '-1300',
        confirmedAmountCents: '-1250',
      })
    ).toBeNull();
    expect(
      badgeFor({
        status: 'TO_REVIEW',
        pending: false,
        expenseId: 'exp-1',
        amountCents: '-1300',
        confirmedAmountCents: '-1250',
      })
    ).toBeNull();
    expect(
      badgeFor({
        status: 'IMPORTED',
        pending: false,
        expenseId: null,
        amountCents: '-1300',
        confirmedAmountCents: '-1250',
      })
    ).toBeNull();
    expect(
      badgeFor({
        status: 'IMPORTED',
        pending: false,
        expenseId: 'exp-1',
        amountCents: '-1250',
        confirmedAmountCents: '-1250',
      })
    ).toBeNull();
    expect(
      badgeFor({
        status: 'IMPORTED',
        pending: false,
        expenseId: 'exp-1',
        amountCents: '-1250',
        confirmedAmountCents: null,
      })
    ).toBeNull();
  });

  it('builds a refund note and trims the earlier comment to keep it', () => {
    expect(absCents('-1250')).toBe(1250n);
    expect(absCents(1250n)).toBe(1250n);
    expect(dollarsFromCents(1250n)).toBe(12.5);
    expect(refundNote(1250n, '2026-12-10')).toBe('Devolución $12.50 el 2026-12-10');
    expect(appendRefundComment(null, 'Devolución $12.50 el 2026-12-10')).toBe(
      'Devolución $12.50 el 2026-12-10'
    );
    expect(appendRefundComment('  ', 'Devolución $12.50 el 2026-12-10')).toBe(
      'Devolución $12.50 el 2026-12-10'
    );
    expect(appendRefundComment('Cafe', 'Devolución $12.50 el 2026-12-10')).toBe(
      'Cafe Devolución $12.50 el 2026-12-10'
    );
    const note = 'Devolución $12.50 el 2026-12-10';
    const trimmed = appendRefundComment('x'.repeat(250), note);
    expect(trimmed.endsWith(note)).toBe(true);
    expect(trimmed.length).toBe(255);
    expect(appendRefundComment('Cafe', 'n'.repeat(255))).toBe('n'.repeat(255));
  });

  it('detects a live suggestion and a reviewable create row', () => {
    expect(hasLiveSuggestion({ matchExpenseId: 'e', matchCardPaymentId: null, matchIncomeId: null })).toBe(
      true
    );
    expect(hasLiveSuggestion({ matchExpenseId: null, matchCardPaymentId: 'p', matchIncomeId: null })).toBe(
      true
    );
    expect(hasLiveSuggestion({ matchExpenseId: null, matchCardPaymentId: null, matchIncomeId: 'i' })).toBe(
      true
    );
    expect(
      hasLiveSuggestion({ matchExpenseId: null, matchCardPaymentId: null, matchIncomeId: null })
    ).toBe(false);
    expect(sameCurrency('USD ', 'USD')).toBe(true);
    expect(() =>
      assertReviewableCreate({ status: 'LINKED', expenseId: null, cardPaymentId: null, incomeId: null } as BankTransaction)
    ).toThrow();
    expect(() =>
      assertReviewableCreate({
        status: 'TO_REVIEW',
        expenseId: 'e',
        cardPaymentId: null,
        incomeId: null,
      } as BankTransaction)
    ).toThrow();
    expect(() =>
      assertReviewableCreate({
        status: 'NEEDS_DATE',
        expenseId: null,
        cardPaymentId: null,
        incomeId: null,
      } as BankTransaction)
    ).not.toThrow();
  });

  it('accepts the income mode that matches the period and rejects the rest', () => {
    expect(() =>
      incomeModeFor(BankIncomeMode.CREATE, false, false, null, 'USD')
    ).not.toThrow();
    expect(argumentOf(() => incomeModeFor(BankIncomeMode.CREATE, true, true, CurrencyCode.USD, 'USD'))).toBe('mode');
    expect(argumentOf(() => incomeModeFor(BankIncomeMode.CREATE, true, false, CurrencyCode.MXN, 'USD'))).toBe(
      'currency'
    );
    expect(() => incomeModeFor(BankIncomeMode.CREATE, true, false, CurrencyCode.USD, 'USD')).not.toThrow();
    expect(() => incomeModeFor(BankIncomeMode.CREATE, true, false, null, 'USD')).not.toThrow();
    expect(argumentOf(() => incomeModeFor(BankIncomeMode.UPDATE_EXISTING, false, false, null, 'USD'))).toBe('mode');
    expect(argumentOf(() => incomeModeFor(BankIncomeMode.UPDATE_EXISTING, true, false, CurrencyCode.USD, 'USD'))).toBe(
      'mode'
    );
    expect(
      argumentOf(() => incomeModeFor(BankIncomeMode.UPDATE_EXISTING, true, true, CurrencyCode.MXN, 'USD'))
    ).toBe('currency');
    expect(() =>
      incomeModeFor(BankIncomeMode.UPDATE_EXISTING, true, true, CurrencyCode.USD, 'USD')
    ).not.toThrow();
    expect(() => incomeModeFor(BankIncomeMode.UPDATE_EXISTING, true, true, null, 'USD')).not.toThrow();
    expect(argumentOf(() => incomeModeFor(BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY, false, false, null, 'USD'))).toBe(
      'mode'
    );
    expect(
      argumentOf(() =>
        incomeModeFor(BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY, true, true, CurrencyCode.USD, 'USD')
      )
    ).toBe('currency');
    expect(() =>
      incomeModeFor(BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY, true, true, CurrencyCode.MXN, 'USD')
    ).not.toThrow();
    expect(periodCurrencyMismatch().extensions.argumentName).toBe('currency');
    expect(convertedTotalRequired().extensions.argumentName).toBe('convertedTotal');
  });
});
