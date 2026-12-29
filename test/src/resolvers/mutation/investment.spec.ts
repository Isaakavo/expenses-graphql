import { InvestmentService } from '../../../../src/service/investment-service.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/service/investment-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('createInvestmentRecord mutation', () => {
  it('maps date to purchasedOn and returns the formatted record', async () => {
    vi.mocked(InvestmentService.prototype.createInvestmentRecord).mockResolvedValue({
      id: 'inv-1',
      userId,
      amount: 1000,
      udiAmount: 117.47,
      udiValue: 8.5123,
      purchasedOn: new Date('2026-02-01T00:00:00Z'),
    });

    const result = await execute(
      'mutation Create($input: InvestmentRecordInput) { createInvestmentRecord(input: $input) { id amount udiAmount udiValue purchasedOn } }',
      { input: { amount: 1000, date: '2026-02-01', udiValue: 8.5123 } }
    );

    expect(InvestmentService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(InvestmentService.prototype.createInvestmentRecord).toHaveBeenCalledWith({
      purchasedOn: new Date('2026-02-01T00:00:00Z'),
      amount: 1000,
      udiValue: 8.5123,
    });
    expect(result.data).toEqual({
      createInvestmentRecord: {
        id: 'inv-1',
        amount: '$1,000.00',
        udiAmount: 117.47,
        udiValue: '$8.5123',
        purchasedOn: '01 Feb 2026',
      },
    });
  });
});
