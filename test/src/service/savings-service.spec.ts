import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Sequelize, Transaction } from 'sequelize';
import { SavingsFundDTO } from '../../../src/dto/index.js';
import {
  CurrencyCode,
  GoalRole,
  SavingsDirection,
  SavingsMovementKind,
} from '../../../src/generated/graphql.js';
import { SavingsMovement } from '../../../src/models/savings-movement.js';
import { SavingsFundRepository } from '../../../src/repository/savings-fund-repository.js';
import {
  FundExpenseRow,
  SavingsLedgerRepository,
} from '../../../src/repository/savings-ledger-repository.js';
import { ExchangeRateService } from '../../../src/service/exchange-rate-service.js';
import { SavingsService } from '../../../src/service/savings-service.js';

const userId = 'test-user';
const transaction = { id: 'tx' } as unknown as Transaction;
const today = new Date('2026-03-15T12:00:00Z');

type FundRepositoryMock = {
  [K in
    | 'getFunds'
    | 'getFundByPk'
    | 'getOrCreateDefaultFund'
    | 'createFund'
    | 'updateFund'
    | 'makeDefault'
    | 'setArchived'
    | 'deleteFund']: ReturnType<typeof vi.fn>;
};

type LedgerRepositoryMock = {
  [K in
    | 'getFundExpenses'
    | 'getFundReimbursements'
    | 'getMovements'
    | 'getCounterparts'
    | 'getGoalFunds'
    | 'getAccruedMonths'
    | 'deleteAutoInterest'
    | 'getMovementByPk'
    | 'earliestMovementDate'
    | 'createMovement'
    | 'createTransfer'
    | 'updateMovement'
    | 'deleteMovement'
    | 'withFundLock'
    | 'countFundGoals'
    | 'countFundExpenses'
    | 'countFundMovements']: ReturnType<typeof vi.fn>;
};

const fund = (overrides: Partial<SavingsFundDTO> = {}): SavingsFundDTO => ({
  id: 'fund-1',
  name: 'Ahorros',
  currency: CurrencyCode.MXN,
  isDefault: false,
  archived: false,
  openingBalance: '1000.00',
  openingDate: '2026-01-01',
  annualRate: null,
  interestSince: '2026-01-01',
  ...overrides,
});

const notStarted = fund({ openingBalance: null, openingDate: null });

const movement = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'mov-1',
    fundId: 'fund-1',
    kind: SavingsMovementKind.DEPOSIT,
    direction: SavingsDirection.IN,
    amount: '100.00',
    occurredOn: '2026-02-10',
    comment: null,
    transferId: null,
    exchangeRate: null,
    auto: false,
    periodMonth: null,
    createdAt: new Date('2026-02-10T00:00:00Z'),
    ...overrides,
  }) as unknown as SavingsMovement;

const expenseRow = (overrides: Partial<FundExpenseRow> = {}): FundExpenseRow => ({
  id: 'exp-1',
  concept: 'Deposit',
  comment: null,
  total: '10.00',
  currency: CurrencyCode.USD,
  originalTotal: null,
  originalCurrency: null,
  payBefore: new Date('2026-02-05T00:00:00Z'),
  goalId: null,
  goalName: null,
  goalRole: null,
  createdAt: new Date('2026-02-05T00:00:00Z'),
  ...overrides,
});

const validation = (argumentName: string) => ({
  extensions: { code: 'VALIDATION_ERROR', argumentName },
});

let service: SavingsService;
let funds: FundRepositoryMock;
let ledger: LedgerRepositoryMock;
let getConversionRate: ReturnType<typeof vi.fn>;
let getDefaultCurrency: ReturnType<typeof vi.fn>;

const fundsById = (...list: SavingsFundDTO[]) =>
  funds.getFundByPk.mockImplementation(async (id: string) => list.find((item) => item.id === id) ?? null);

beforeEach(() => {
  funds = {
    getFunds: vi.fn(),
    getFundByPk: vi.fn().mockResolvedValue(fund()),
    getOrCreateDefaultFund: vi.fn().mockResolvedValue(fund({ id: 'default-fund', isDefault: true })),
    createFund: vi.fn().mockImplementation(async (write) => ({ id: 'new-fund', ...write })),
    updateFund: vi.fn().mockImplementation(async (id, patch) => ({ ...fund(), id, ...patch })),
    makeDefault: vi.fn().mockImplementation(async (id) => fund({ id, isDefault: true })),
    setArchived: vi.fn().mockImplementation(async (id, archived) => fund({ id, archived })),
    deleteFund: vi.fn().mockResolvedValue(true),
  };
  ledger = {
    getFundExpenses: vi.fn().mockResolvedValue([]),
    getFundReimbursements: vi.fn().mockResolvedValue([]),
    getMovements: vi.fn().mockResolvedValue([]),
    getCounterparts: vi.fn().mockResolvedValue([]),
    getGoalFunds: vi.fn().mockResolvedValue(new Map()),
    getAccruedMonths: vi.fn().mockResolvedValue([]),
    deleteAutoInterest: vi.fn(),
    getMovementByPk: vi.fn().mockResolvedValue(null),
    earliestMovementDate: vi.fn().mockResolvedValue(null),
    createMovement: vi.fn().mockImplementation(async (write) => movement({ ...write, id: 'created' })),
    createTransfer: vi.fn(),
    updateMovement: vi.fn(),
    deleteMovement: vi.fn().mockResolvedValue(true),
    withFundLock: vi.fn().mockImplementation(async (_ids, work) => work(transaction)),
    countFundGoals: vi.fn().mockResolvedValue(0),
    countFundExpenses: vi.fn().mockResolvedValue(0),
    countFundMovements: vi.fn().mockResolvedValue(0),
  };
  getConversionRate = vi.fn().mockResolvedValue({ rate: '20.0000000000', rateDate: '2026-02-05' });
  getDefaultCurrency = vi.fn().mockResolvedValue(CurrencyCode.USD);
  service = new SavingsService(userId, new Sequelize('sqlite::memory:', { logging: false }), () => today);
  service.fundRepository = funds as unknown as SavingsFundRepository;
  service.ledgerRepository = ledger as unknown as SavingsLedgerRepository;
  service.exchangeRates = { getConversionRate } as unknown as ExchangeRateService;
  Object.assign(service, { userSettingsService: { getDefaultCurrency } });
});

describe('SavingsService clock', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the system date by default', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-07-04T10:00:00Z'));

    expect(new SavingsService(userId, new Sequelize('sqlite::memory:', { logging: false })).todayIso()).toBe(
      '2026-07-04'
    );
  });
});

describe('fund lookups', () => {
  it('creates the default fund in the default currency of the user', async () => {
    funds.getOrCreateDefaultFund.mockImplementation(async (name: string, currency: () => Promise<CurrencyCode>) =>
      fund({ id: 'default-fund', name, currency: await currency(), isDefault: true })
    );

    await expect(service.getDefaultFund()).resolves.toMatchObject({
      id: 'default-fund',
      name: 'Ahorros',
      currency: CurrencyCode.USD,
    });
    expect(getDefaultCurrency).toHaveBeenCalledTimes(1);
  });

  it('throws SAVINGS_FUND_NOT_FOUND for an unknown fund', async () => {
    funds.getFundByPk.mockResolvedValue(null);

    await expect(service.getFund('missing')).rejects.toMatchObject({
      extensions: { code: 'SAVINGS_FUND_NOT_FOUND' },
    });
  });

  it('keeps an open fund and falls back to the default for an archived or missing one', async () => {
    fundsById(fund({ id: 'open' }), fund({ id: 'archived', archived: true }));

    await expect(service.openFundOrDefault('open')).resolves.toBe('open');
    await expect(service.openFundOrDefault('archived')).resolves.toBe('default-fund');
    await expect(service.openFundOrDefault('missing')).resolves.toBe('default-fund');
  });
});

describe('ledger reads', () => {
  it('returns an empty ledger and no summary for a fund without opening balance', async () => {
    funds.getFundByPk.mockResolvedValue(notStarted);

    await expect(service.getLedger('fund-1')).resolves.toEqual({ fund: notStarted, movements: [] });
    await expect(service.getSummary('fund-1')).resolves.toBeNull();
    expect(ledger.getMovements).not.toHaveBeenCalled();
  });

  it('leaves the counterpart empty when the other leg of a transfer is gone', async () => {
    ledger.getMovements.mockResolvedValue([movement({ transferId: 'transfer-1', kind: 'TRANSFER_OUT', direction: 'OUT' })]);
    ledger.getCounterparts.mockResolvedValue([]);

    const { movements } = await service.getLedger('fund-1');

    expect(ledger.getCounterparts).toHaveBeenCalledWith(['transfer-1'], {});
    expect(movements).toEqual([
      expect.objectContaining({ id: 'mov-1', transferId: 'transfer-1', counterpartFundId: null, amount: 10000n }),
    ]);
  });

  it('reports an unconverted reimbursement without amount when no rate is available', async () => {
    getConversionRate.mockRejectedValue(new Error('down'));
    ledger.getFundReimbursements.mockResolvedValue([
      {
        id: 'reimb-1',
        goalId: 'goal-1',
        goalName: 'Trip',
        goalCurrency: CurrencyCode.USD,
        amount: '50.00',
        receivedOn: '2026-02-20',
        comment: null,
        createdAt: new Date('2026-02-20T00:00:00Z'),
      },
    ]);

    const { movements } = await service.getLedger('fund-1');

    expect(movements).toEqual([
      expect.objectContaining({ id: 'reimb-1', source: 'REIMBURSEMENT', amount: null, concept: 'Trip' }),
    ]);
  });
});

describe('interest accrual', () => {
  const accruing = fund({ annualRate: '0.120000' });

  it('posts nothing when the fund stopped accruing before the lock was taken', async () => {
    funds.getFundByPk.mockResolvedValueOnce(accruing).mockResolvedValue(fund());

    await service.getLedger('fund-1');

    expect(ledger.withFundLock).toHaveBeenCalledWith('fund-1', expect.any(Function));
    expect(ledger.createMovement).not.toHaveBeenCalled();
  });

  it('retries with fresh rates when a foreign expense appears while waiting for the lock', async () => {
    funds.getFundByPk.mockResolvedValue(accruing);
    ledger.getFundExpenses
      .mockResolvedValueOnce([])
      .mockResolvedValue([expenseRow()]);

    await service.getLedger('fund-1');

    expect(ledger.withFundLock).toHaveBeenCalledTimes(2);
    expect(getConversionRate).toHaveBeenCalledWith(CurrencyCode.USD, CurrencyCode.MXN, '2026-02-05');
    expect(ledger.createMovement.mock.calls.map(([write]) => [write.periodMonth, write.amount])).toEqual([
      ['2026-01-01', '10.00'],
      ['2026-02-01', '12.10'],
    ]);
    expect(ledger.createMovement).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'INTEREST', direction: 'IN', auto: true, occurredOn: '2026-02-01' }),
      { transaction }
    );
  });
});

describe('createFund validation', () => {
  const input = {
    name: 'Emergencias',
    currency: CurrencyCode.MXN,
    openingBalance: 0,
    openingDate: '2026-03-01',
  };

  it.each([
    [{ name: '   ' }, 'name'],
    [{ name: 'a'.repeat(101) }, 'name'],
    [{ openingBalance: -1 }, 'openingBalance'],
    [{ annualRate: 101 }, 'annualRate'],
    [{ annualRate: Number.NaN }, 'annualRate'],
    [{ openingDate: '2026-03-16' }, 'openingDate'],
  ])('rejects %o with a VALIDATION_ERROR', async (change, argumentName) => {
    await expect(service.createFund({ ...input, ...change })).rejects.toMatchObject(validation(argumentName));
    expect(funds.createFund).not.toHaveBeenCalled();
  });

  it('explains the allowed range of an opening balance', async () => {
    await expect(service.createFund({ ...input, openingBalance: -1 })).rejects.toThrow(
      'openingBalance must be at least 0 and at most 9999999999.99'
    );
  });
});

describe('updateFund', () => {
  it('refuses to unset the default fund or make an archived fund the default', async () => {
    fundsById(fund({ id: 'default', isDefault: true }), fund({ id: 'archived', archived: true }));

    await expect(service.updateFund({ id: 'default', isDefault: false })).rejects.toMatchObject(
      validation('isDefault')
    );
    await expect(service.updateFund({ id: 'archived', isDefault: true })).rejects.toMatchObject(
      validation('isDefault')
    );
    expect(funds.updateFund).not.toHaveBeenCalled();
  });

  it('accepts isDefault false on a fund that is not the default', async () => {
    await expect(service.updateFund({ id: 'fund-1', isDefault: false })).resolves.toEqual(fund());
    expect(funds.makeDefault).not.toHaveBeenCalled();
  });

  it('requires the opening balance and date together', async () => {
    await expect(service.updateFund({ id: 'fund-1', openingBalance: 10 })).rejects.toMatchObject(
      validation('openingDate')
    );
    await expect(service.updateFund({ id: 'fund-1', openingDate: '2026-01-01' })).rejects.toMatchObject(
      validation('openingBalance')
    );
  });

  it('rejects an opening date in the future', async () => {
    await expect(
      service.updateFund({ id: 'fund-1', openingBalance: 10, openingDate: '2026-03-16' })
    ).rejects.toMatchObject(validation('openingDate'));
  });

  it('keeps the rate when a reopened fund is sent the same rate', async () => {
    funds.getFundByPk.mockResolvedValue(fund({ annualRate: '0.050000' }));

    await service.updateFund({ id: 'fund-1', openingBalance: 500, openingDate: '2026-02-01', annualRate: 5 });

    expect(ledger.deleteAutoInterest).toHaveBeenCalledWith('fund-1', {}, { transaction });
    expect(funds.updateFund).toHaveBeenCalledWith(
      'fund-1',
      { openingBalance: '500.00', openingDate: '2026-02-01', interestSince: '2026-02-01' },
      { transaction }
    );
  });

  it('stores a new rate on a reopened fund without restarting interest at today', async () => {
    funds.getFundByPk.mockResolvedValue(fund({ annualRate: '0.050000' }));

    await service.updateFund({ id: 'fund-1', openingBalance: 500, openingDate: '2026-02-01', annualRate: 7.5 });

    expect(funds.updateFund).toHaveBeenCalledWith(
      'fund-1',
      { annualRate: '0.075000', openingBalance: '500.00', openingDate: '2026-02-01', interestSince: '2026-02-01' },
      { transaction }
    );
  });

  it('ignores an undefined rate on a reopened fund', async () => {
    await service.updateFund({
      id: 'fund-1',
      openingBalance: 500,
      openingDate: '2026-02-01',
      annualRate: undefined,
    });

    expect(funds.updateFund.mock.calls[0][1]).not.toHaveProperty('annualRate');
  });
});

describe('archive and delete', () => {
  it('returns an archived fund unchanged', async () => {
    const archived = fund({ archived: true });
    funds.getFundByPk.mockResolvedValue(archived);

    await expect(service.archiveFund('fund-1')).resolves.toBe(archived);
    expect(funds.setArchived).not.toHaveBeenCalled();
  });

  it('refuses to delete the default fund', async () => {
    funds.getFundByPk.mockResolvedValue(fund({ isDefault: true }));

    await expect(service.deleteFund('fund-1')).rejects.toMatchObject(validation('id'));
    expect(funds.deleteFund).not.toHaveBeenCalled();
  });
});

describe('ledger links', () => {
  it('names savingsFundId when an unlinked expense points at an archived fund', async () => {
    funds.getFundByPk.mockResolvedValue(fund({ archived: true }));

    await expect(service.assertOpenLedgers([{ goalId: null, savingsFundId: 'fund-1' }])).rejects.toMatchObject(
      validation('savingsFundId')
    );
  });

  it('accepts a goal whose fund is unknown', async () => {
    ledger.getGoalFunds.mockResolvedValue(new Map());

    await expect(service.assertOpenLedgers([{ goalId: 'goal-1' }])).resolves.toBeUndefined();
    expect(ledger.getGoalFunds).toHaveBeenCalledWith(['goal-1'], { transaction: undefined });
    expect(funds.getFundByPk).not.toHaveBeenCalled();
  });

  it('names goalId when an edit moves a goal expense into an archived fund', async () => {
    ledger.getGoalFunds.mockResolvedValue(new Map([['goal-1', 'fund-1']]));
    funds.getFundByPk.mockResolvedValue(fund({ archived: true }));

    await expect(
      service.assertLedgerEdit({ goalId: null, savingsFundId: null }, { goalId: 'goal-1' }, false)
    ).rejects.toMatchObject(validation('goalId'));
  });

  it('restates nothing for expenses outside any fund', async () => {
    await service.restateFor([null, undefined], '2026-02-10');

    expect(ledger.withFundLock).not.toHaveBeenCalled();
  });
});

describe('movements', () => {
  it('refuses to describe a movement of a fund without opening balance', async () => {
    funds.getFundByPk.mockResolvedValue(notStarted);

    await expect(service.toMovementDTO(movement())).rejects.toMatchObject({
      extensions: { code: 'SAVINGS_FUND_NOT_STARTED' },
    });
  });

  it.each([
    [{ amount: 0 }, 'amount', 'amount must be greater than 0 and at most 9999999999.99'],
    [{ comment: 'a'.repeat(256) }, 'comment', 'comment must be at most 255 characters'],
  ])('rejects a deposit with %o', async (change, argumentName, message) => {
    await expect(
      service.addMovement({
        fundId: 'fund-1',
        kind: SavingsMovementKind.DEPOSIT,
        amount: 10,
        date: '2026-02-10',
        ...change,
      })
    ).rejects.toMatchObject({ message, ...validation(argumentName) });
    expect(ledger.createMovement).not.toHaveBeenCalled();
  });

  it('throws SAVINGS_MOVEMENT_NOT_FOUND when updating an unknown movement', async () => {
    await expect(
      service.updateMovement({ id: 'missing', amount: 10, date: '2026-02-10' })
    ).rejects.toMatchObject({ extensions: { code: 'SAVINGS_MOVEMENT_NOT_FOUND' } });
  });

  it('only lets adjustments change direction', async () => {
    ledger.getMovementByPk.mockResolvedValue(movement());

    await expect(
      service.updateMovement({ id: 'mov-1', amount: 10, date: '2026-02-10', direction: SavingsDirection.OUT })
    ).rejects.toMatchObject(validation('direction'));
    expect(ledger.updateMovement).not.toHaveBeenCalled();
  });

  it('changes the direction of an adjustment', async () => {
    const adjustment = movement({ kind: SavingsMovementKind.ADJUSTMENT });
    ledger.getMovementByPk.mockResolvedValue(adjustment);
    ledger.updateMovement.mockImplementation(async (_id, changes) => movement({ ...changes, kind: 'ADJUSTMENT' }));

    const updated = await service.updateMovement({
      id: 'mov-1',
      amount: 25,
      date: '2026-02-12',
      direction: SavingsDirection.OUT,
    });

    expect(ledger.updateMovement).toHaveBeenCalledWith(
      'mov-1',
      { amount: '25.00', occurredOn: '2026-02-12', comment: null, direction: SavingsDirection.OUT },
      { transaction }
    );
    expect(updated).toMatchObject({ direction: SavingsDirection.OUT, amount: 2500n });
  });
});

describe('transfer', () => {
  const input = { fromFundId: 'mxn', toFundId: 'usd', amount: 100, date: '2026-02-10' };

  beforeEach(() => {
    fundsById(
      fund({ id: 'mxn' }),
      fund({ id: 'mxn-2' }),
      fund({ id: 'usd', currency: CurrencyCode.USD })
    );
  });

  it('rejects another amount between funds of the same currency', async () => {
    await expect(
      service.transfer({ ...input, toFundId: 'mxn-2', toAmount: 90 })
    ).rejects.toMatchObject(validation('toAmount'));
    expect(ledger.createTransfer).not.toHaveBeenCalled();
  });

  it('rejects a conversion that rounds to nothing', async () => {
    getConversionRate.mockResolvedValue({ rate: '0.0000000001', rateDate: '2026-02-10' });

    await expect(service.transfer(input)).rejects.toMatchObject({
      message: 'toAmount must be greater than 0',
      ...validation('toAmount'),
    });
    expect(getConversionRate).toHaveBeenCalledWith(CurrencyCode.MXN, CurrencyCode.USD, '2026-02-10');
    expect(ledger.createTransfer).not.toHaveBeenCalled();
  });
});

describe('reconcile', () => {
  it('only reconciles with interest or an adjustment', async () => {
    await expect(
      service.reconcile({ fundId: 'fund-1', actualBalance: 10, kind: SavingsMovementKind.DEPOSIT })
    ).rejects.toMatchObject(validation('kind'));
    expect(funds.getFundByPk).not.toHaveBeenCalled();
  });

  it('adjusts the balance on the given date', async () => {
    const result = await service.reconcile({
      fundId: 'fund-1',
      actualBalance: 900,
      date: '2026-02-10',
      kind: SavingsMovementKind.ADJUSTMENT,
    });

    expect(ledger.createMovement).toHaveBeenCalledWith(
      {
        fundId: 'fund-1',
        kind: SavingsMovementKind.ADJUSTMENT,
        direction: SavingsDirection.OUT,
        amount: '100.00',
        occurredOn: '2026-02-10',
        comment: null,
      },
      { transaction }
    );
    expect(result).toMatchObject({ direction: SavingsDirection.OUT, date: '2026-02-10', amount: 10000n });
  });

  it('rejects an invalid date', async () => {
    await expect(
      service.reconcile({
        fundId: 'fund-1',
        actualBalance: 900,
        date: '2026-02-30',
        kind: SavingsMovementKind.ADJUSTMENT,
      })
    ).rejects.toMatchObject(validation('date'));
  });
});

describe('goal expenses in a fund', () => {
  it('reads a goal contribution as money in and a goal spending as money out', async () => {
    ledger.getFundExpenses.mockResolvedValue([
      expenseRow({ id: 'c', currency: CurrencyCode.MXN, goalId: 'g', goalName: 'Trip', goalRole: GoalRole.CONTRIBUTION }),
      expenseRow({ id: 's', currency: CurrencyCode.MXN, goalId: 'g', goalName: 'Trip', goalRole: GoalRole.SPENDING }),
    ]);

    const { movements } = await service.getLedger('fund-1');

    expect(movements.map((item) => [item.id, item.source, item.direction])).toEqual([
      ['c', 'GOAL_CONTRIBUTION', 'IN'],
      ['s', 'GOAL_SPENDING', 'OUT'],
    ]);
  });
});
