import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { fetchTodayUdiValue } from '../../../src/clients/banxico/udi-client.js';
import { InvestmentDto, InvestmentFeeDTO } from '../../../src/dto/investment-dto.js';
import { InvestmentRepository } from '../../../src/repository/investment-repository.js';
import { InvestmentService } from '../../../src/service/investment-service.js';

vi.mock('../../../src/clients/banxico/udi-client.js', () => ({
  fetchTodayUdiValue: vi.fn(),
}));

const userId = 'test-user';
const purchasedOn = new Date('2026-01-15T00:00:00Z');
let service: InvestmentService;
let repository: Pick<
  InvestmentRepository,
  'createInvestmentRecord' | 'getAllInvestmentRecords' | 'getInvestmentFee'
>;

const fee: InvestmentFeeDTO = {
  id: '1',
  userId,
  monthlyBonus: 0.5,
  udiCommission: 0.25,
  yearlyBonus: 6,
  monthlyTotalBonus: 0.75,
  dateAdded: purchasedOn,
};

const record = (id: string, amount: number, udiValue: number, udiAmount: number): InvestmentDto => ({
  id,
  userId,
  amount,
  udiValue,
  udiAmount,
  purchasedOn,
});

const udiResponse = (dato: string) => ({
  bmx: { series: [{ datos: [{ dato, fecha: '27/12/2026' }] }] },
}) as Awaited<ReturnType<typeof fetchTodayUdiValue>>;

beforeEach(() => {
  vi.mocked(fetchTodayUdiValue).mockReset();
  repository = {
    createInvestmentRecord: vi.fn().mockImplementation(async (input) => ({ id: 'inv-1', userId, ...input })),
    getAllInvestmentRecords: vi.fn(),
    getInvestmentFee: vi.fn().mockResolvedValue(fee),
  };
  service = new InvestmentService(userId, new Sequelize('sqlite::memory:', { logging: false }));
  Object.assign(service, { investmentRepository: repository });
});

describe('InvestmentService', () => {
  describe('createInvestmentRecord', () => {
    it('uses the given UDI value to compute the UDIs bought', async () => {
      const created = await service.createInvestmentRecord({ amount: 1000, udiValue: 8, purchasedOn });

      expect(fetchTodayUdiValue).not.toHaveBeenCalled();
      expect(repository.createInvestmentRecord).toHaveBeenCalledWith({
        amount: 1000,
        udiValue: 8,
        udiAmount: 125,
        purchasedOn,
      });
      expect(created).toMatchObject({ id: 'inv-1', udiAmount: 125 });
    });

    it('fetches today’s UDI value from Banxico when none is given', async () => {
      vi.mocked(fetchTodayUdiValue).mockResolvedValue(udiResponse('8.5'));

      await service.createInvestmentRecord({ amount: 850, purchasedOn });

      expect(repository.createInvestmentRecord).toHaveBeenCalledWith({
        amount: 850,
        udiValue: 8.5,
        udiAmount: 100,
        purchasedOn,
      });
    });
  });

  it('adds the fee of the user to every record', async () => {
    vi.mocked(repository.getAllInvestmentRecords).mockResolvedValue([record('inv-1', 1000, 8, 125)]);

    const result = await service.getAllInvestmentRecords();

    expect(repository.getInvestmentFee).toHaveBeenCalledWith(1);
    expect(result).toEqual([
      {
        ...record('inv-1', 1000, 8, 125),
        fee: 0.25,
        conversion: 4,
        feeConversion: 2,
        monthlyBonus: 0.5,
        udiCommission: 0.25,
      },
    ]);
  });

  it('fails with NOT_FOUND when the user has records but no fee', async () => {
    vi.mocked(repository.getAllInvestmentRecords).mockResolvedValue([record('inv-1', 1000, 8, 125)]);
    vi.mocked(repository.getInvestmentFee).mockResolvedValue(null);

    await expect(service.getAllInvestmentRecords()).rejects.toMatchObject({
      message: 'Investment fee record not found',
      extensions: { code: 'NOT_FOUND' },
    });
  });

  it('returns no records when the user has neither records nor a fee', async () => {
    vi.mocked(repository.getAllInvestmentRecords).mockResolvedValue([]);
    vi.mocked(repository.getInvestmentFee).mockResolvedValue(null);

    await expect(service.getAllInvestmentRecords()).resolves.toEqual([]);
  });

  it('values every UDI bought at today’s price', async () => {
    vi.mocked(repository.getAllInvestmentRecords).mockResolvedValue([
      record('inv-1', 1000, 8, 125),
      record('inv-2', 500, 10, 50),
    ]);
    vi.mocked(fetchTodayUdiValue).mockResolvedValue(udiResponse('9'));

    const result = await service.calculateInvestmentDetails();

    expect(result).toEqual({
      totalSpent: 1500,
      totalOfUdis: 175,
      udiValue: '9',
      conversion: 1575,
      financialReturn: 75,
    });
  });

  it('returns the first UDI value of the Banxico series', async () => {
    vi.mocked(fetchTodayUdiValue).mockResolvedValue(udiResponse('8.123456'));

    await expect(service.fetchUdiValue()).resolves.toEqual({ dato: '8.123456', fecha: '27/12/2026' });
  });
});
