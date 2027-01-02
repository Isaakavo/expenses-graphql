import {
  appendDismissedMatch,
  centsOf,
  currentSuggestion,
  expenseMatchCandidates,
  expensePostedOn,
  incomeMatchCandidate,
  paymentMatchCandidates,
  readDismissedMatches,
  suggestBankMatch,
  type BankMatchInput,
} from '../../../src/utils/bank-matching.js';

const expense = (
  id: string,
  postedOn: string,
  amountCents = 1250n,
  extras: Partial<BankMatchInput['expenses'][number]> = {}
) => ({
  id,
  cardId: 'card-1',
  amountCents,
  currency: 'USD',
  originalAmountCents: null,
  originalCurrency: null,
  postedOn,
  categoryKey: null,
  ...extras,
});

const input = (overrides: Partial<BankMatchInput> = {}): BankMatchInput => ({
  kind: 'EXPENSE',
  cardId: 'card-1',
  isDebit: true,
  amountCents: -1250n,
  currency: 'USD',
  postedOn: '2026-12-10',
  dismissed: [],
  expenses: [],
  payments: [],
  periodIncome: null,
  linkedExpenseIds: [],
  linkedPaymentIds: [],
  linkedIncomeIds: [],
  creditCardIds: ['card-2'],
  mateCardId: null,
  ...overrides,
});

describe('bank matching', () => {
  it('reads dismissed matches from an array or a JSON string and ignores junk', () => {
    expect(readDismissedMatches([{ kind: 'expense', id: 'e1' }])).toEqual([
      { kind: 'expense', id: 'e1' },
    ]);
    expect(readDismissedMatches('[{"kind":"income","id":"i1"}]')).toEqual([
      { kind: 'income', id: 'i1' },
    ]);
    expect(readDismissedMatches('not-json')).toEqual([]);
    expect(readDismissedMatches({ kind: 'expense', id: 'e1' })).toEqual([]);
    expect(readDismissedMatches([null, { kind: 'other', id: 'x' }, { kind: 'card_payment' }])).toEqual(
      []
    );
  });

  it('matches an expense on the same card, amount or original total, and date window', () => {
    const matched = suggestBankMatch(
      input({
        expenses: [
          expense('late', '2026-12-16'),
          expense('early', '2026-12-07'),
          expense('foreign', '2026-12-10', 2000n, {
            currency: 'MXN',
            originalAmountCents: 1250n,
            originalCurrency: 'USD',
          }),
          expense('other-card', '2026-12-10', 1250n, { cardId: 'card-9' }),
          expense('linked', '2026-12-10'),
          expense('far', '2026-12-06'),
        ],
        linkedExpenseIds: ['linked'],
      })
    );
    expect(matched.matchExpenseId).toBe('foreign');
    expect(
      expenseMatchCandidates(
        input({
          expenses: [expense('early', '2026-12-07'), expense('after', '2026-12-15')],
        })
      ).map((row) => row.id)
    ).toEqual(['early', 'after']);
  });

  it('keeps the expense, payment, savings and refund windows on their boundaries', () => {
    expect(
      expenseMatchCandidates(
        input({
          expenses: [
            expense('before', '2026-12-07'),
            expense('too-early', '2026-12-06'),
            expense('after', '2026-12-15'),
            expense('too-late', '2026-12-16'),
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['before', 'after']);
    expect(
      paymentMatchCandidates(
        input({
          kind: 'CARD_PAYMENT',
          cardId: 'card-2',
          isDebit: false,
          amountCents: 2500n,
          payments: [
            { id: 'on-limit', cardId: 'card-2', amountCents: 2500n, paidOn: '2026-12-13' },
            { id: 'past-limit', cardId: 'card-2', amountCents: 2500n, paidOn: '2026-12-14' },
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['on-limit']);
    expect(
      expenseMatchCandidates(
        input({
          kind: 'SAVINGS_TRANSFER',
          amountCents: -5000n,
          expenses: [
            expense('save-on', '2026-12-13', 5000n, { categoryKey: 'SAVINGS' }),
            expense('save-late', '2026-12-14', 5000n, { categoryKey: 'SAVINGS' }),
            expense('save-short', '2026-12-10', 4999n, { categoryKey: 'SAVINGS' }),
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['save-on']);
    expect(
      expenseMatchCandidates(
        input({
          kind: 'REFUND',
          cardId: 'card-2',
          isDebit: false,
          amountCents: 800n,
          expenses: [
            expense('equal', '2026-12-10', 800n, { cardId: 'card-2' }),
            expense('short', '2026-12-10', 799n, { cardId: 'card-2' }),
            expense('day-60', '2026-10-11', 2000n, { cardId: 'card-2' }),
            expense('day-61', '2026-10-10', 2000n, { cardId: 'card-2' }),
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['equal', 'day-60']);
  });

  it('compares expense, refund and savings amounts in the bank currency', () => {
    expect(
      expenseMatchCandidates(
        input({
          expenses: [
            expense('mxn', '2026-12-10', 1250n, { currency: 'MXN' }),
            expense('usd-original', '2026-12-10', 20000n, {
              currency: 'MXN',
              originalAmountCents: 1250n,
              originalCurrency: 'USD',
            }),
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['usd-original']);
    expect(
      expenseMatchCandidates(
        input({
          kind: 'REFUND',
          cardId: 'card-2',
          amountCents: 800n,
          expenses: [
            expense('mxn-big', '2026-12-09', 50000n, { cardId: 'card-2', currency: 'MXN' }),
            expense('usd-refund', '2026-12-09', 900n, { cardId: 'card-2' }),
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['usd-refund']);
    expect(
      expenseMatchCandidates(
        input({
          kind: 'SAVINGS_TRANSFER',
          amountCents: -5000n,
          expenses: [
            expense('save-mxn', '2026-12-10', 5000n, { categoryKey: 'SAVINGS', currency: 'MXN' }),
            expense('save-original', '2026-12-10', 90000n, {
              categoryKey: 'SAVINGS',
              currency: 'MXN',
              originalAmountCents: 5000n,
              originalCurrency: 'USD',
            }),
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['save-original']);
  });

  it('drops a linked expense from an expense match and keeps it for a refund', () => {
    expect(
      expenseMatchCandidates(
        input({
          expenses: [expense('linked', '2026-12-10')],
          linkedExpenseIds: ['linked'],
        })
      ).map((row) => row.id)
    ).toEqual([]);
    expect(
      expenseMatchCandidates(
        input({
          kind: 'REFUND',
          cardId: 'card-2',
          amountCents: 800n,
          expenses: [expense('linked', '2026-12-08', 2000n, { cardId: 'card-2' })],
          linkedExpenseIds: ['linked'],
        })
      ).map((row) => row.id)
    ).toEqual(['linked']);
  });

  it('includes an installment row and skips a dismissed expense', () => {
    expect(
      suggestBankMatch(
        input({
          expenses: [expense('series-2', '2026-12-11')],
          dismissed: [{ kind: 'expense', id: 'series-2' }],
        })
      ).matchExpenseId
    ).toBeNull();
    expect(
      suggestBankMatch(input({ expenses: [expense('series-2', '2026-12-11')] })).matchExpenseId
    ).toBe('series-2');
  });

  it('picks the closest expense when two share the same distance', () => {
    expect(
      suggestBankMatch(
        input({
          expenses: [expense('b', '2026-12-09'), expense('a', '2026-12-11')],
        })
      ).matchExpenseId
    ).toBe('a');
  });

  it('matches a recorded card payment on the same credit card or, for debit, any credit card', () => {
    const payments = [
      { id: 'pay-1', cardId: 'card-2', amountCents: 2500n, paidOn: '2026-12-11' },
      { id: 'pay-old', cardId: 'card-2', amountCents: 2500n, paidOn: '2026-12-01' },
    ];
    expect(
      suggestBankMatch(
        input({
          kind: 'CARD_PAYMENT',
          cardId: 'card-2',
          isDebit: false,
          amountCents: 2500n,
          payments,
        })
      ).matchCardPaymentId
    ).toBe('pay-1');
    expect(
      paymentMatchCandidates(
        input({
          kind: 'CARD_PAYMENT',
          isDebit: true,
          amountCents: -2500n,
          payments,
        })
      ).map((row) => row.id)
    ).toEqual(['pay-1']);
    expect(
      paymentMatchCandidates(
        input({
          kind: 'EXPENSE',
          payments,
        })
      )
    ).toEqual([]);
    expect(
      paymentMatchCandidates(
        input({
          kind: 'CARD_PAYMENT',
          isDebit: true,
          amountCents: -2500n,
          payments,
          linkedPaymentIds: ['pay-1'],
        })
      )
    ).toEqual([]);
    expect(
      paymentMatchCandidates(
        input({
          kind: 'CARD_PAYMENT',
          isDebit: true,
          amountCents: -2500n,
          payments,
          dismissed: [{ kind: 'card_payment', id: 'pay-1' }],
        })
      )
    ).toEqual([]);
    expect(
      paymentMatchCandidates(
        input({
          kind: 'CARD_PAYMENT',
          cardId: 'card-2',
          isDebit: false,
          amountCents: 2500n,
          payments: [{ id: 'other', cardId: 'card-9', amountCents: 2500n, paidOn: '2026-12-10' }],
        })
      )
    ).toEqual([]);
    expect(
      paymentMatchCandidates(
        input({
          kind: 'CARD_PAYMENT',
          isDebit: true,
          amountCents: -2500n,
          mateCardId: 'card-2',
          creditCardIds: ['card-2', 'card-9'],
          payments: [
            { id: 'mate', cardId: 'card-2', amountCents: 2500n, paidOn: '2026-12-10' },
            { id: 'other-card', cardId: 'card-9', amountCents: 2500n, paidOn: '2026-12-10' },
          ],
        })
      ).map((row) => row.id)
    ).toEqual(['mate']);
  });

  it('matches payroll to the period income without comparing amounts', () => {
    expect(
      suggestBankMatch(
        input({
          kind: 'INCOME',
          amountCents: 400000n,
          periodIncome: { id: 'inc-1' },
        })
      ).matchIncomeId
    ).toBe('inc-1');
    expect(
      incomeMatchCandidate(
        input({
          kind: 'INCOME',
          periodIncome: { id: 'inc-1' },
          linkedIncomeIds: ['inc-1'],
        })
      )
    ).toBeNull();
    expect(
      incomeMatchCandidate(
        input({
          kind: 'INCOME',
          periodIncome: { id: 'inc-1' },
          dismissed: [{ kind: 'income', id: 'inc-1' }],
        })
      )
    ).toBeNull();
    expect(incomeMatchCandidate(input({ kind: 'INCOME' }))).toBeNull();
  });

  it('matches the closest refund that is large enough and not after the bank date', () => {
    expect(
      suggestBankMatch(
        input({
          kind: 'REFUND',
          cardId: 'card-2',
          isDebit: false,
          amountCents: 800n,
          expenses: [
            expense('small', '2026-12-09', 500n, { cardId: 'card-2' }),
            expense('later', '2026-12-11', 2000n, { cardId: 'card-2' }),
            expense('old', '2026-10-01', 2000n, { cardId: 'card-2' }),
            expense('far', '2026-12-01', 2000n, { cardId: 'card-2' }),
            expense('near', '2026-12-08', 2000n, { cardId: 'card-2' }),
          ],
        })
      ).matchExpenseId
    ).toBe('near');
  });

  it('matches a savings transfer only to a SAVINGS expense of the same amount', () => {
    expect(
      suggestBankMatch(
        input({
          kind: 'SAVINGS_TRANSFER',
          amountCents: -5000n,
          expenses: [
            expense('food', '2026-12-10', 5000n, { categoryKey: 'FOOD' }),
            expense('save', '2026-12-09', 5000n, { categoryKey: 'SAVINGS' }),
          ],
        })
      ).matchExpenseId
    ).toBe('save');
  });

  it('returns no suggestion for other inflows or when nothing matches', () => {
    expect(suggestBankMatch(input({ kind: 'OTHER_INFLOW', amountCents: 1200n }))).toEqual({
      matchExpenseId: null,
      matchCardPaymentId: null,
      matchIncomeId: null,
    });
  });

  it('reads the current suggestion and appends a dismiss once', () => {
    expect(currentSuggestion({ matchExpenseId: 'e1', matchCardPaymentId: null, matchIncomeId: null })).toEqual({
      kind: 'expense',
      id: 'e1',
    });
    expect(
      currentSuggestion({ matchExpenseId: null, matchCardPaymentId: 'p1', matchIncomeId: null })
    ).toEqual({ kind: 'card_payment', id: 'p1' });
    expect(
      currentSuggestion({ matchExpenseId: null, matchCardPaymentId: null, matchIncomeId: 'i1' })
    ).toEqual({ kind: 'income', id: 'i1' });
    expect(
      currentSuggestion({ matchExpenseId: null, matchCardPaymentId: null, matchIncomeId: null })
    ).toBeNull();
    expect(appendDismissedMatch([{ kind: 'expense', id: 'e1' }], { kind: 'expense', id: 'e1' })).toEqual([
      { kind: 'expense', id: 'e1' },
    ]);
    expect(appendDismissedMatch([], { kind: 'income', id: 'i1' })).toEqual([
      { kind: 'income', id: 'i1' },
    ]);
  });

  it('converts stored amounts and expense dates without floats in the matcher', () => {
    expect(centsOf('12.50')).toBe(1250n);
    expect(centsOf(12.5)).toBe(1250n);
    expect(expensePostedOn(new Date('2026-12-10T00:00:00Z'))).toBe('2026-12-10');
  });
});
