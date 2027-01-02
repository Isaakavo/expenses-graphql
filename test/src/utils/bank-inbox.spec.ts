import {
  cardPaymentPairIds,
  classifyInboxRow,
  datesWithinPairWindow,
  daysApart,
  firstTwoWords,
  pairedMateCardId,
  pairedTransactionIdFor,
  periodLabelFor,
  periodView,
  projectPeriodForDate,
  storedCategory,
  suggestedCategoryFor,
  suggestedKindFor,
} from '../../../src/utils/bank-inbox.js';

describe('suggestedKindFor', () => {
  it('classifies card payments, payroll, refunds, savings transfers, other inflows and expenses', () => {
    expect(suggestedKindFor(false, 2500n, 'thank you payment')).toBe('CARD_PAYMENT');
    expect(suggestedKindFor(true, -2500n, 'online pymt')).toBe('CARD_PAYMENT');
    expect(suggestedKindFor(true, -2500n, 'pago tarjeta')).toBe('CARD_PAYMENT');
    expect(suggestedKindFor(true, 400000n, 'acme payroll')).toBe('INCOME');
    expect(suggestedKindFor(true, 400000n, 'dir dep acme')).toBe('INCOME');
    expect(suggestedKindFor(true, 400000n, 'direct dep acme')).toBe('INCOME');
    expect(suggestedKindFor(true, 400000n, 'nomina acme')).toBe('INCOME');
    expect(suggestedKindFor(false, 1800n, 'store credit')).toBe('REFUND');
    expect(suggestedKindFor(true, -5000n, 'transfer to savings')).toBe('SAVINGS_TRANSFER');
    expect(suggestedKindFor(true, -5000n, 'online transfer')).toBe('SAVINGS_TRANSFER');
    expect(suggestedKindFor(true, -5000n, 'to savings')).toBe('SAVINGS_TRANSFER');
    expect(suggestedKindFor(true, -5000n, 'amex')).toBe('SAVINGS_TRANSFER');
    expect(suggestedKindFor(false, 2500n, 'thank you')).toBe('CARD_PAYMENT');
    expect(suggestedKindFor(true, -5000n, 'amex payment')).toBe('CARD_PAYMENT');
    expect(suggestedKindFor(true, 2500n, 'online payment')).toBe('OTHER_INFLOW');
    expect(suggestedKindFor(false, 400000n, 'acme payroll')).toBe('REFUND');
    expect(suggestedKindFor(true, 5000n, 'online transfer')).toBe('OTHER_INFLOW');
    expect(suggestedKindFor(true, 1200n, 'venmo cashout')).toBe('OTHER_INFLOW');
    expect(suggestedKindFor(true, -1250n, 'coffee shop')).toBe('EXPENSE');
    expect(suggestedKindFor(false, -3200n, 'coffee shop')).toBe('EXPENSE');
    expect(suggestedKindFor(false, -3200n, 'card payment')).toBe('EXPENSE');
    expect(suggestedKindFor(true, 0n, 'zero')).toBe('EXPENSE');
    expect(suggestedKindFor(false, 0n, 'zero')).toBe('EXPENSE');
  });
});

describe('suggestedCategoryFor', () => {
  const hints = [
    {
      concept: 'Coffee Shop',
      categoryId: 'food',
      subcategoryId: 'out',
      createdAt: new Date('2026-12-01T00:00:00Z'),
    },
    {
      concept: 'Coffee Shop downtown',
      categoryId: 'food',
      subcategoryId: 'out',
      createdAt: new Date('2026-12-02T00:00:00Z'),
    },
    {
      concept: 'Coffee Beans',
      categoryId: 'home',
      subcategoryId: 'market',
      createdAt: new Date('2026-12-03T00:00:00Z'),
    },
    {
      concept: 'Coffee Beans',
      categoryId: 'food',
      subcategoryId: 'out',
      createdAt: new Date('2026-11-01T00:00:00Z'),
    },
  ];

  it('uses the last expense with the same normalized description', () => {
    expect(suggestedCategoryFor('coffee shop', hints)).toEqual({
      categoryId: 'food',
      subcategoryId: 'out',
    });
  });

  it('prefers the latest exact description over the two-word fallback', () => {
    expect(
      suggestedCategoryFor('coffee shop', [
        {
          concept: 'Coffee Shop downtown',
          categoryId: 'home',
          subcategoryId: 'market',
          createdAt: new Date('2026-12-04T00:00:00Z'),
        },
        {
          concept: 'Coffee Shop downtown',
          categoryId: 'home',
          subcategoryId: 'market',
          createdAt: new Date('2026-12-03T00:00:00Z'),
        },
        {
          concept: 'Coffee Shop',
          categoryId: 'travel',
          subcategoryId: 'bus',
          createdAt: new Date('2026-11-01T00:00:00Z'),
        },
        {
          concept: 'Coffee Shop',
          categoryId: 'food',
          subcategoryId: 'out',
          createdAt: new Date('2026-12-02T00:00:00Z'),
        },
      ])
    ).toEqual({ categoryId: 'food', subcategoryId: 'out' });
  });

  it('falls back to the most frequent category among the first two words', () => {
    expect(suggestedCategoryFor('coffee shop extra', hints)).toEqual({
      categoryId: 'food',
      subcategoryId: 'out',
    });
  });

  it('breaks a frequency tie with the more recent expense', () => {
    expect(
      suggestedCategoryFor('coffee beans bag', [
        {
          concept: 'Coffee Beans',
          categoryId: 'food',
          subcategoryId: 'out',
          createdAt: new Date('2026-11-01T00:00:00Z'),
        },
        {
          concept: 'Coffee Beans',
          categoryId: 'home',
          subcategoryId: 'market',
          createdAt: new Date('2026-12-03T00:00:00Z'),
        },
      ])
    ).toEqual({ categoryId: 'home', subcategoryId: 'market' });
    expect(
      suggestedCategoryFor('coffee beans bag', [
        {
          concept: 'Coffee Beans',
          categoryId: 'home',
          subcategoryId: 'market',
          createdAt: new Date('2026-12-03T00:00:00Z'),
        },
        {
          concept: 'Coffee Beans',
          categoryId: 'food',
          subcategoryId: 'out',
          createdAt: new Date('2026-11-01T00:00:00Z'),
        },
      ])
    ).toEqual({ categoryId: 'home', subcategoryId: 'market' });
  });

  it('leaves the suggestion empty when nothing matches', () => {
    expect(suggestedCategoryFor('unseen merchant', hints)).toBeNull();
    expect(suggestedCategoryFor('', hints)).toBeNull();
  });

  it('keeps a more frequent older category over a newer rare one', () => {
    expect(
      suggestedCategoryFor('metro card ride', [
        {
          concept: 'Metro Card',
          categoryId: 'food',
          subcategoryId: 'out',
          createdAt: new Date('2026-12-05T00:00:00Z'),
        },
        {
          concept: 'Metro Card',
          categoryId: 'travel',
          subcategoryId: 'bus',
          createdAt: new Date('2026-12-04T00:00:00Z'),
        },
        {
          concept: 'Metro Card',
          categoryId: 'travel',
          subcategoryId: 'bus',
          createdAt: new Date('2026-12-01T00:00:00Z'),
        },
        {
          concept: 'Metro Card',
          categoryId: 'travel',
          subcategoryId: 'bus',
          createdAt: new Date('2026-11-15T00:00:00Z'),
        },
        {
          concept: 'Metro Card',
          categoryId: 'other',
          subcategoryId: 'misc',
          createdAt: new Date('2026-10-01T00:00:00Z'),
        },
      ])
    ).toEqual({ categoryId: 'travel', subcategoryId: 'bus' });
  });
});

describe('firstTwoWords', () => {
  it('keeps the first two words of a normalized description', () => {
    expect(firstTwoWords('coffee shop downtown')).toBe('coffee shop');
    expect(firstTwoWords('coffee')).toBe('coffee');
  });
});

describe('projectPeriodForDate', () => {
  const periods = [
    { id: 'p1', from: '2026-12-01', to: '2026-12-14' },
    { id: 'p2', from: '2026-12-15', to: '2026-12-28' },
  ];

  it('returns the existing period that covers the date', () => {
    expect(projectPeriodForDate('2026-12-10', periods)).toEqual({
      periodId: 'p1',
      start: '2026-12-01',
      end: '2026-12-14',
      willBeCreated: false,
      startsBeforeFirstPeriod: false,
    });
    expect(periodLabelFor(projectPeriodForDate('2026-12-10', periods))).toBe(
      '2026-12-01 - 2026-12-14'
    );
  });

  it('projects the next 14-day period after the last one', () => {
    expect(projectPeriodForDate('2026-12-30', periods)).toEqual({
      periodId: null,
      start: '2026-12-29',
      end: '2027-01-11',
      willBeCreated: true,
      startsBeforeFirstPeriod: false,
    });
    expect(periodLabelFor(projectPeriodForDate('2026-12-30', periods))).toBe(
      'Periodo nuevo 2026-12-29 - 2027-01-11'
    );
  });

  it('projects a period that starts on the transaction date when no period exists', () => {
    expect(projectPeriodForDate('2026-12-10', [])).toMatchObject({
      start: '2026-12-10',
      end: '2026-12-23',
      willBeCreated: true,
      startsBeforeFirstPeriod: false,
    });
  });

  it('warns when the date is before the first period and starts the projection on that date', () => {
    expect(projectPeriodForDate('2026-11-20', periods)).toEqual({
      periodId: null,
      start: '2026-11-20',
      end: '2026-11-30',
      willBeCreated: true,
      startsBeforeFirstPeriod: true,
    });
  });

  it('projects a full 14-day window when the date is more than 14 days before the first period', () => {
    expect(projectPeriodForDate('2026-11-01', periods)).toMatchObject({
      start: '2026-11-01',
      end: '2026-11-14',
      startsBeforeFirstPeriod: true,
    });
    expect(projectPeriodForDate('2027-01-12', periods)).toMatchObject({
      start: '2027-01-12',
      end: '2027-01-25',
      willBeCreated: true,
    });
  });

  it('shortens a projected period that would overlap the next existing one', () => {
    expect(
      projectPeriodForDate('2026-12-16', [
        { id: 'p1', from: '2026-12-01', to: '2026-12-14' },
        { id: 'p3', from: '2026-12-20', to: '2026-12-31' },
      ])
    ).toMatchObject({
      start: '2026-12-15',
      end: '2026-12-19',
      willBeCreated: true,
    });
  });
});

describe('cardPaymentPairIds', () => {
  const debit = {
    id: 'd1',
    isDebit: true,
    amountCents: -2500n,
    postedOn: '2026-12-10',
    status: 'TO_REVIEW' as const,
    pairId: null,
  };
  const credit = {
    id: 'c1',
    isDebit: false,
    amountCents: 2500n,
    postedOn: '2026-12-12',
    status: 'TO_REVIEW' as const,
    pairId: null,
  };

  it('pairs a debit outflow and a credit inflow with the same amount within 3 days', () => {
    const pairs = cardPaymentPairIds([debit, credit]);
    expect(pairs.get('d1')).toBe(pairs.get('c1'));
    expect(pairs.get('d1')).toEqual(expect.any(String));
    expect(pairedTransactionIdFor('d1', pairs.get('d1') ?? null, [
      { id: 'd1', pairId: pairs.get('d1') ?? null },
      { id: 'c1', pairId: pairs.get('c1') ?? null },
    ])).toBe('c1');
  });

  it('keeps an existing pair id and leaves a lone side unpaired', () => {
    const kept = cardPaymentPairIds([
      { ...debit, pairId: 'pair-1' },
      { ...credit, pairId: 'pair-1' },
    ]);
    expect(kept.get('d1')).toBe('pair-1');
    expect(cardPaymentPairIds([debit]).get('d1')).toBeNull();
    expect(datesWithinPairWindow('2026-12-10', '2026-12-13')).toBe(true);
    expect(daysApart('2026-12-10', '2026-12-14')).toBe(4);
    expect(datesWithinPairWindow('2026-12-10', '2026-12-14')).toBe(false);
    expect(
      cardPaymentPairIds([debit, { ...credit, postedOn: '2026-12-13' }]).get('d1')
    ).toEqual(expect.any(String));
    expect(
      cardPaymentPairIds([debit, { ...credit, postedOn: '2026-12-14' }]).get('d1')
    ).toBeNull();
  });

  it('does not pair a 1-cent difference, a debit inflow, a credit outflow, or linked rows', () => {
    expect(
      cardPaymentPairIds([debit, { ...credit, amountCents: 2499n }]).get('d1')
    ).toBeNull();
    expect(
      cardPaymentPairIds([
        { ...debit, amountCents: 2500n },
        { ...credit, amountCents: -2500n },
      ]).get('d1')
    ).toBeNull();
    expect(
      cardPaymentPairIds([
        { ...debit, status: 'LINKED', pairId: 'pair-linked' },
        { ...credit, status: 'LINKED', pairId: 'pair-linked' },
      ]).get('d1')
    ).toBeNull();
    expect(
      cardPaymentPairIds([
        { ...debit, status: 'IMPORTED' },
        credit,
      ]).get('c1')
    ).toBeNull();
  });

  it('assigns a closer unused partner even when an older pair id is stored', () => {
    const pairs = cardPaymentPairIds([
      { ...debit, pairId: 'pair-1' },
      { ...credit, pairId: 'pair-1', postedOn: '2026-12-12' },
      { ...credit, id: 'c-near', postedOn: '2026-12-10' },
    ]);
    expect(pairs.get('d1')).toBe(pairs.get('c-near'));
    expect(pairs.get('c1')).toBeNull();
  });

  it('picks the closest unused partner when several amounts match', () => {
    const pairs = cardPaymentPairIds([
      debit,
      { ...credit, id: 'c-far', postedOn: '2026-12-13' },
      { ...credit, id: 'c-near', postedOn: '2026-12-10' },
      { ...debit, id: 'd2', postedOn: '2026-12-13' },
    ]);
    expect(pairs.get('d1')).toBe(pairs.get('c-near'));
    expect(pairs.get('d2')).toBe(pairs.get('c-far'));
  });

  it('breaks a same-day tie by credit id when one debit matches two credits', () => {
    const pairs = cardPaymentPairIds([
      debit,
      { ...credit, id: 'c-b', postedOn: '2026-12-10' },
      { ...credit, id: 'c-a', postedOn: '2026-12-10' },
    ]);
    expect(pairs.get('d1')).toBe(pairs.get('c-a'));
    expect(pairs.get('c-b')).toBeNull();
  });

  it('does not pair ignored rows or rows without a date', () => {
    expect(
      cardPaymentPairIds([
        { ...debit, status: 'IGNORED' },
        credit,
        { ...debit, id: 'd-date', postedOn: null, status: 'NEEDS_DATE' },
      ]).get('c1')
    ).toBeNull();
    expect(pairedTransactionIdFor('d1', null, [])).toBeNull();
    expect(pairedTransactionIdFor('d1', 'missing', [{ id: 'd1', pairId: 'missing' }])).toBeNull();
  });

  it('returns the mate card and null when the pair mate is missing or has no card', () => {
    const pairIds = new Map<string, string | null>([
      ['d1', 'pair-1'],
      ['c1', 'pair-1'],
    ]);
    const debit = { id: 'd1', status: 'TO_REVIEW' as const };
    expect(
      pairedMateCardId(debit, 'pair-1', [{ row: { id: 'd1', cardId: 'debit' } }, { row: { id: 'c1', cardId: 'credit' } }], pairIds)
    ).toBe('credit');
    expect(pairedMateCardId(debit, 'pair-1', [{ row: { id: 'd1', cardId: 'debit' } }], pairIds)).toBeNull();
    expect(
      pairedMateCardId(debit, 'pair-1', [{ row: { id: 'd1', cardId: 'debit' } }, { row: { id: 'c1', cardId: null } }], pairIds)
    ).toBeNull();
    expect(pairedMateCardId(debit, null, [], pairIds)).toBeNull();
    expect(pairedMateCardId({ id: 'd1', status: 'LINKED' }, 'pair-1', [], pairIds)).toBeNull();
  });
});

describe('classifyInboxRow', () => {
  const mapped = [{ accountId: 'acc-1', isDebit: true }];
  const row = {
    id: 'txn-1',
    accountId: 'acc-1',
    cardId: 'card-1',
    amountCents: '-1250',
    normalizedDescription: 'coffee shop',
    postedOn: '2026-12-10',
    status: 'TO_REVIEW' as const,
    pairId: null,
  };

  it('classifies a mapped row and drops rows that are not inbox rows', () => {
    expect(classifyInboxRow(row, mapped, () => null)).toEqual([
      expect.objectContaining({
        kind: 'EXPENSE',
        categoryId: null,
        candidate: expect.objectContaining({ id: 'txn-1', isDebit: true }),
      }),
    ]);
    expect(classifyInboxRow({ ...row, accountId: null }, mapped, () => null)).toEqual([]);
    expect(classifyInboxRow({ ...row, cardId: null }, mapped, () => null)).toEqual([]);
    expect(classifyInboxRow({ ...row, accountId: 'other' }, mapped, () => null)).toEqual([]);
  });

  it('takes the category from the given lookup', () => {
    const stored = { ...row, suggestedCategoryId: 'food', suggestedSubcategoryId: 'out' };
    expect(classifyInboxRow(stored, mapped, (item) => storedCategory(item))).toEqual([
      expect.objectContaining({ kind: 'EXPENSE', categoryId: 'food', subcategoryId: 'out' }),
    ]);
  });
});

describe('periodView', () => {
  const periods = [{ id: 'p1', from: '2026-12-01', to: '2026-12-15' }];

  it('uses the loaded period that covers the date', () => {
    expect(periodView('2026-12-10', periods)).toEqual({
      periodId: 'p1',
      periodLabel: '2026-12-01 - 2026-12-15',
      periodWillBeCreated: false,
      startsBeforeFirstPeriod: false,
    });
  });

  it('projects a new period when none covers the date', () => {
    expect(periodView('2026-11-20', periods)).toEqual({
      periodId: null,
      periodLabel: periodLabelFor(projectPeriodForDate('2026-11-20', periods)),
      periodWillBeCreated: true,
      startsBeforeFirstPeriod: true,
    });
  });

  it('leaves an undated movement without a period', () => {
    expect(periodView(null, periods)).toEqual({
      periodId: null,
      periodLabel: '',
      periodWillBeCreated: false,
      startsBeforeFirstPeriod: false,
    });
  });
});
