import { InvestmentService } from '../../../../src/service/investment-service.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/service/investment-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('allInvestmentRecords query', () => {
  it('returns the formatted investment records of the user', async () => {
    vi.mocked(InvestmentService.prototype.getAllInvestmentRecords).mockResolvedValue([
      {
        id: 'inv-1',
        userId,
        amount: 1000,
        udiAmount: 120.5,
        udiValue: 8.3,
        monthlyBonus: 0.5,
        udiCommission: 0.2,
        conversion: 4.15,
        feeConversion: 1.66,
        purchasedOn: new Date('2026-01-10T00:00:00Z'),
      },
    ]);

    const result = await execute(
      '{ allInvestmentRecords { id userId amount udiAmount udiValue monthlyPremium fee conversion feeConversion purchasedOn } }'
    );

    expect(InvestmentService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      allInvestmentRecords: [
        {
          id: 'inv-1',
          userId,
          amount: '$1,000.00',
          udiAmount: 120.5,
          udiValue: '$8.3',
          monthlyPremium: 0.5,
          fee: 0.2,
          conversion: '$4.15',
          feeConversion: '$1.66',
          purchasedOn: '10 Jan 2026',
        },
      ],
    });
  });
});

describe('investmentDetails query', () => {
  it('formats the money fields and rounds the udis to two decimals', async () => {
    vi.mocked(InvestmentService.prototype.calculateInvestmentDetails).mockResolvedValue({
      totalSpent: 1000,
      totalOfUdis: 120.4567,
      udiValue: '8.512345',
      financialReturn: 25.5,
      conversion: 1025.5,
    });

    const result = await execute('{ investmentDetails { totalSpent totalOfUdis udiValue financialReturn conversion } }');

    expect(InvestmentService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      investmentDetails: {
        totalSpent: '$1,000.00',
        totalOfUdis: 120.46,
        udiValue: '8.512345',
        financialReturn: '$25.50',
        conversion: '$1,025.50',
      },
    });
  });
});

describe('udiValue query', () => {
  it('maps the Banxico fields to amount and date', async () => {
    vi.mocked(InvestmentService.prototype.fetchUdiValue).mockResolvedValue({ dato: '8.512345', fecha: '27/12/2026' });

    const result = await execute('{ udiValue { amount date } }');

    expect(InvestmentService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({ udiValue: { amount: '8.512345', date: '27/12/2026' } });
  });
});
