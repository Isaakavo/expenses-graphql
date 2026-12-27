import DataLoader from 'dataloader';
import { SavingsService } from '../../../../src/service/savings-service.js';
import { SavingsSummaryDTO } from '../../../../src/dto/index.js';
import { buildContext, buildLoaders, execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { fundDto, movementDto } from '../fixtures.js';

vi.mock('../../../../src/service/savings-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(SavingsService.prototype.todayIso).mockReturnValue('2026-02-15');
});

const FUNDS_QUERY = 'query Funds($includeArchived: Boolean) { savingsFunds(includeArchived: $includeArchived) { id archived openingBalance annualRate } }';

describe('savingsFunds query', () => {
  it('asks for archived funds only when includeArchived is true', async () => {
    vi.mocked(SavingsService.prototype.getFunds).mockResolvedValue([
      fundDto(),
      fundDto({ id: 'fund-2', archived: true, openingBalance: null, annualRate: null }),
    ]);

    const result = await execute(FUNDS_QUERY, { includeArchived: true });

    expect(SavingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(SavingsService.prototype.getFunds).toHaveBeenCalledWith(true);
    expect(result.data).toEqual({
      savingsFunds: [
        { id: 'fund-1', archived: false, openingBalance: '$1,500.50', annualRate: 10.5 },
        { id: 'fund-2', archived: true, openingBalance: null, annualRate: null },
      ],
    });
  });

  it.each([
    ['omitted', {}],
    ['null', { includeArchived: null }],
    ['false', { includeArchived: false }],
  ])('excludes archived funds when includeArchived is %s', async (_, variables) => {
    vi.mocked(SavingsService.prototype.getFunds).mockResolvedValue([]);

    const result = await execute(FUNDS_QUERY, variables);

    expect(SavingsService.prototype.getFunds).toHaveBeenCalledWith(false);
    expect(result.data).toEqual({ savingsFunds: [] });
  });

  it('resolves the fund summary through the savings summaries loader', async () => {
    vi.mocked(SavingsService.prototype.getFunds).mockResolvedValue([fundDto(), fundDto({ id: 'fund-2' })]);
    const summaries: Record<string, SavingsSummaryDTO | null> = {
      'fund-1': { balance: 250075n, scheduled: -1000n, pendingRateCount: 2 },
      'fund-2': null,
    };
    const loadSummaries = vi.fn(async (ids: readonly string[]) => ids.map((id) => summaries[id]));
    const context = buildContext({
      loaders: buildLoaders({ savingsSummaries: new DataLoader(loadSummaries) }),
    });

    const result = await execute(
      '{ savingsFunds { id summary { balance scheduled pendingRateCount } } }',
      {},
      context
    );

    expect(loadSummaries).toHaveBeenCalledWith(['fund-1', 'fund-2']);
    expect(result.data).toEqual({
      savingsFunds: [
        { id: 'fund-1', summary: { balance: '$2,500.75', scheduled: '-$10.00', pendingRateCount: 2 } },
        { id: 'fund-2', summary: null },
      ],
    });
  });
});

describe('savingsLedger query', () => {
  it('returns the fund and its movements flagged as scheduled after today', async () => {
    vi.mocked(SavingsService.prototype.getLedger).mockResolvedValue({
      fund: fundDto(),
      movements: [
        movementDto(),
        movementDto({ id: 'mov-2', date: '2026-03-01', amount: null, exchangeRate: '17.25' }),
      ],
    });

    const result = await execute(
      `query Ledger($fundId: ID!) {
        savingsLedger(fundId: $fundId) {
          fund { id name }
          movements { id amount date scheduled exchangeRate source direction editable }
        }
      }`,
      { fundId: 'fund-1' }
    );

    expect(SavingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(SavingsService.prototype.getLedger).toHaveBeenCalledWith('fund-1');
    expect(result.data).toEqual({
      savingsLedger: {
        fund: { id: 'fund-1', name: 'Emergency' },
        movements: [
          {
            id: 'mov-1',
            amount: '$123.45',
            date: '2026-02-10',
            scheduled: false,
            exchangeRate: null,
            source: 'DEPOSIT',
            direction: 'IN',
            editable: true,
          },
          {
            id: 'mov-2',
            amount: null,
            date: '2026-03-01',
            scheduled: true,
            exchangeRate: 17.25,
            source: 'DEPOSIT',
            direction: 'IN',
            editable: true,
          },
        ],
      },
    });
  });
});
