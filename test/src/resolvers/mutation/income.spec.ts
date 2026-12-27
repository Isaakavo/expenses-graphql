import { Income } from '../../../../src/models/index.js';
import { Period } from '../../../../src/models/periods.js';
import { IncomeService } from '../../../../src/service/income-service.js';
import { logger } from '../../../../src/logger.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { incomeDto } from '../fixtures.js';

vi.mock('../../../../src/service/income-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const INCOME_FIELDS = 'id total currency comment paymentDate { date fortnight } period { id startDate }';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createIncome mutation', () => {
  it('creates the income through the service and returns it formatted', async () => {
    vi.mocked(IncomeService.prototype.createIncome).mockResolvedValue(incomeDto());
    const input = { total: 20000, currency: 'MXN', comment: 'salary', paymentDate: '2026-03-20' };

    const result = await execute(
      `mutation Create($input: CreateIncomeInput!) { createIncome(input: $input) { ${INCOME_FIELDS} } }`,
      { input }
    );

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(IncomeService.prototype.createIncome).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({
      createIncome: {
        id: 'income-1',
        total: '$20,000.00',
        currency: 'MXN',
        comment: 'salary',
        paymentDate: { date: '20 Mar 2026', fortnight: 'SECOND' },
        period: { id: 'period-1', startDate: '01 March 2026' },
      },
    });
  });
});

describe('updateIncome mutation', () => {
  const UPDATE_MUTATION = `mutation Update($input: UpdateIncomeInput) { updateIncome(input: $input) { ${INCOME_FIELDS} } }`;

  const updatedIncome = () =>
    Income.build(
      {
        id: 'income-1',
        userId,
        total: 21000,
        currency: 'USD',
        paymentDate: new Date('2026-03-10T00:00:00Z'),
        comment: 'raise',
        createdAt: new Date('2026-03-01T00:00:00Z'),
        updatedAt: new Date('2026-03-02T00:00:00Z'),
        period: {
          id: 'period-1',
          userId,
          startDate: new Date('2026-03-01T00:00:00Z'),
          endDate: new Date('2026-03-15T00:00:00Z'),
          createdAt: new Date('2026-03-01T00:00:00Z'),
          updatedAt: new Date('2026-03-01T00:00:00Z'),
        },
      },
      { include: [{ model: Period, as: 'period' }] }
    );

  it('maps incomeId to id and forwards the new values', async () => {
    vi.mocked(IncomeService.prototype.updateIncome).mockResolvedValue(updatedIncome());

    const result = await execute(UPDATE_MUTATION, {
      input: { incomeId: 'income-1', total: 21000, currency: 'USD', comment: 'raise', paymentDate: '2026-03-10' },
    });

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(IncomeService.prototype.updateIncome).toHaveBeenCalledWith({
      id: 'income-1',
      total: 21000,
      currency: 'USD',
      comment: 'raise',
      paymentDate: '2026-03-10',
    });
    expect(result.data).toEqual({
      updateIncome: {
        id: 'income-1',
        total: '$21,000.00',
        currency: 'USD',
        comment: 'raise',
        paymentDate: { date: '10 Mar 2026', fortnight: 'FIRST' },
        period: { id: 'period-1', startDate: '01 March 2026' },
      },
    });
  });

  it('sends an undefined currency when the client sends null so the stored one is kept', async () => {
    vi.mocked(IncomeService.prototype.updateIncome).mockResolvedValue(updatedIncome());

    await execute(UPDATE_MUTATION, {
      input: { incomeId: 'income-1', total: 21000, currency: null, paymentDate: '2026-03-10' },
    });

    expect(vi.mocked(IncomeService.prototype.updateIncome).mock.calls[0][0]).toMatchObject({ currency: undefined });
  });
});

describe('deleteIncomeById mutation', () => {
  it('passes the arguments to the service and returns its result', async () => {
    vi.mocked(IncomeService.prototype.deleteIncome).mockResolvedValue(true);

    const result = await execute('mutation Delete($id: ID!) { deleteIncomeById(id: $id) }', { id: 'income-1' });

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(IncomeService.prototype.deleteIncome).toHaveBeenCalledWith({ id: 'income-1' });
    expect(result.data).toEqual({ deleteIncomeById: true });
  });

  it('surfaces a missing income as an error and logs it', async () => {
    vi.mocked(IncomeService.prototype.deleteIncome).mockRejectedValue(new Error('Income with id x not found'));

    const result = await execute('mutation Delete($id: ID!) { deleteIncomeById(id: $id) }', { id: 'x' });

    expect(result.errors?.[0]).toMatchObject({ message: 'Income with id x not found', path: ['deleteIncomeById'] });
    expect(logger.error).toHaveBeenCalledWith('[deleteIncomeById] Income with id x not found', expect.anything());
  });
});
