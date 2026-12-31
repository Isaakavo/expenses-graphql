import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { adaptIncomeDTO } from '../../../src/adapters/income-adapter.js';
import { CurrencyCode } from '../../../src/generated/graphql.js';
import { logger } from '../../../src/logger.js';
import { Income } from '../../../src/models/index.js';
import { IncomeRepository } from '../../../src/repository/income-repository.js';
import { PeriodRepository } from '../../../src/repository/period-repository.js';
import { IncomeService } from '../../../src/service/income-service.js';

type FoundPeriod = Awaited<ReturnType<PeriodRepository['getPeriodBy']>>;
type MockedIncomeRepository = Pick<
  IncomeRepository,
  'getAllIncomes' | 'getIncomeByPeriod' | 'getIncomeByMonth' | 'deleteIncomeById' | 'updateIncome'
>;

const userId = 'test-user';
const paymentDate = new Date('2026-04-03T00:00:00Z');
let service: IncomeService;
let incomeRepository: MockedIncomeRepository;
let periodRepository: Pick<PeriodRepository, 'getPeriodBy'>;

const transaction = { commit: vi.fn(), rollback: vi.fn() };
const sequelize = {
  transaction: vi.fn().mockResolvedValue(transaction),
} as unknown as Sequelize;

const period = {
  id: 'period-1',
  userId,
  startDate: new Date('2026-04-01T00:00:00Z'),
  endDate: new Date('2026-04-14T00:00:00Z'),
  createdAt: new Date('2026-04-01T00:00:00Z'),
  updatedAt: new Date('2026-04-01T00:00:00Z'),
};

const income = (id: string, total: number, currency: CurrencyCode) =>
  ({
    id,
    userId,
    total,
    currency,
    comment: 'Salary',
    paymentDate,
    period,
    createdAt: '2026-04-03',
    updatedAt: '2026-04-03',
  }) as unknown as Income;

beforeEach(() => {
  vi.clearAllMocks();
  incomeRepository = {
    getAllIncomes: vi.fn(),
    getIncomeByPeriod: vi.fn(),
    getIncomeByMonth: vi.fn(),
    deleteIncomeById: vi.fn(),
    updateIncome: vi.fn(),
  };
  periodRepository = { getPeriodBy: vi.fn() };
  service = new IncomeService(userId, sequelize);
  Object.assign(service, {
    incomeRepository,
    periodRepository,
    bankTransactions: { ignoreLiveLinks: vi.fn().mockResolvedValue(0) },
  });
});

describe('IncomeService', () => {
  it('adapts every income of the user', async () => {
    vi.mocked(incomeRepository.getAllIncomes).mockResolvedValue([
      income('i1', 1000, CurrencyCode.MXN),
    ]);

    const result = await service.getAllIncomes();

    expect(result).toEqual([
      expect.objectContaining({
        id: 'i1',
        total: 1000,
        currency: CurrencyCode.MXN,
        period: expect.objectContaining({ id: 'period-1' }),
      }),
    ]);
  });

  describe('getIncomeByPeriod', () => {
    it('forwards the date range and totals the incomes overall and per currency', async () => {
      vi.mocked(incomeRepository.getIncomeByPeriod).mockResolvedValue([
        income('i1', 1000, CurrencyCode.MXN),
        income('i2', 250.5, CurrencyCode.USD),
        income('i3', 500, CurrencyCode.MXN),
      ]);

      const result = await service.getIncomeByPeriod(
        'period-1',
        new Date('2026-04-01T00:00:00Z'),
        new Date('2026-04-14T00:00:00Z')
      );

      expect(incomeRepository.getIncomeByPeriod).toHaveBeenCalledWith(
        'period-1',
        new Date('2026-04-01T00:00:00Z'),
        new Date('2026-04-14T00:00:00Z')
      );
      expect(result.incomesTotal).toBe(1750.5);
      expect(result.incomesTotalByCurrency).toEqual({ MXN: 1500, USD: 250.5 });
      expect(result.incomes.map((adapted) => adapted.total)).toEqual([
        '$1,000.00',
        '$250.50',
        '$500.00',
      ]);
      expect(result.incomes[0]).toMatchObject({
        id: 'i1',
        paymentDate: { date: '03 Apr 2026' },
        period: { id: 'period-1', startDate: '01 April 2026' },
      });
    });

    it('passes an open range when no dates are given', async () => {
      vi.mocked(incomeRepository.getIncomeByPeriod).mockResolvedValue([]);

      const result = await service.getIncomeByPeriod('period-1');

      expect(incomeRepository.getIncomeByPeriod).toHaveBeenCalledWith(
        'period-1',
        undefined,
        undefined
      );
      expect(result).toEqual({ incomes: [], incomesTotal: 0, incomesTotalByCurrency: {} });
    });
  });

  it('returns the incomes grouped by month from the repository', async () => {
    const grouped = [{ month: 'April', year: '2026', total: '1000', incomes: [] }];
    vi.mocked(incomeRepository.getIncomeByMonth).mockResolvedValue(grouped);

    await expect(service.getIncomeBy()).resolves.toBe(grouped);
  });

  it('deletes the income by id', async () => {
    vi.mocked(incomeRepository.deleteIncomeById).mockResolvedValue(true);

    await expect(service.deleteIncome({ id: 'i1' })).resolves.toBe(true);
    expect(incomeRepository.deleteIncomeById).toHaveBeenCalledWith('i1');
  });

  describe('updateIncome', () => {
    const input = {
      id: 'i1',
      total: 1200,
      comment: 'Bonus',
      paymentDate,
    };

    it('moves the income to the period of its payment date and commits', async () => {
      const updated = adaptIncomeDTO(income('i1', 1200, CurrencyCode.USD));
      vi.mocked(periodRepository.getPeriodBy).mockResolvedValue(period as unknown as FoundPeriod);
      vi.mocked(incomeRepository.updateIncome).mockResolvedValue(updated);

      const result = await service.updateIncome({ ...input, currency: CurrencyCode.USD });

      expect(result).toBe(updated);
      expect(periodRepository.getPeriodBy).toHaveBeenCalledWith(
        { date: paymentDate },
        { transaction }
      );
      expect(incomeRepository.updateIncome).toHaveBeenCalledWith(
        { ...input, currency: CurrencyCode.USD, periodId: 'period-1' },
        { transaction }
      );
      expect(transaction.commit).toHaveBeenCalledTimes(1);
      expect(transaction.rollback).not.toHaveBeenCalled();
    });

    it('leaves the currency out of the update when none is given', async () => {
      vi.mocked(periodRepository.getPeriodBy).mockResolvedValue(period as unknown as FoundPeriod);

      await service.updateIncome(input);

      expect(vi.mocked(incomeRepository.updateIncome).mock.calls[0][0]).not.toHaveProperty(
        'currency'
      );
    });

    it('rolls back, logs and rethrows when the repository fails', async () => {
      const error = vi.spyOn(logger, 'error').mockReturnValue(logger);
      vi.mocked(periodRepository.getPeriodBy).mockResolvedValue(period as unknown as FoundPeriod);
      vi.mocked(incomeRepository.updateIncome).mockRejectedValue(new Error('boom'));

      await expect(service.updateIncome(input)).rejects.toThrow('boom');

      expect(error).toHaveBeenCalledWith('Error updating income: boom');
      expect(transaction.rollback).toHaveBeenCalledTimes(1);
      expect(transaction.commit).not.toHaveBeenCalled();
      error.mockRestore();
    });

    it('rejects a payment date without a period as a validation error and rolls back', async () => {
      const error = vi.spyOn(logger, 'error').mockReturnValue(logger);
      vi.mocked(periodRepository.getPeriodBy).mockResolvedValue(null);

      await expect(service.updateIncome(input)).rejects.toMatchObject({
        message: 'No period found for the payment date',
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'paymentDate' },
      });

      expect(incomeRepository.updateIncome).not.toHaveBeenCalled();
      expect(transaction.rollback).toHaveBeenCalledTimes(1);
      error.mockRestore();
    });
  });
});
