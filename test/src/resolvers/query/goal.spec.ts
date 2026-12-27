import { GraphQLError } from 'graphql';
import DataLoader from 'dataloader';
import { GoalService } from '../../../../src/service/goal-service.js';
import { logger } from '../../../../src/logger.js';
import { GoalReimbursementDTO } from '../../../../src/dto/index.js';
import { buildContext, buildLoaders, execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { expenseDto, goalDto, reimbursementDto } from '../fixtures.js';

vi.mock('../../../../src/service/goal-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const GOAL_FIELDS = `
  id name kind targetAmount currency startDate endDate
  fund { id name annualRate openingBalance }
  defaultCard { id bank }
`;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('goals query', () => {
  it('returns the adapted goals of the user', async () => {
    vi.mocked(GoalService.prototype.getGoals).mockResolvedValue([
      goalDto(),
      goalDto({ id: 'goal-2', targetAmount: null, fund: null, defaultCard: null }),
    ]);

    const result = await execute(`{ goals { ${GOAL_FIELDS} } }`);

    expect(result.errors).toBeUndefined();
    expect(GoalService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      goals: [
        {
          id: 'goal-1',
          name: 'Trip',
          kind: 'SAVINGS',
          targetAmount: '$5,000.00',
          currency: 'MXN',
          startDate: '2026-01-01',
          endDate: null,
          fund: { id: 'fund-1', name: 'Emergency', annualRate: 10.5, openingBalance: '$1,500.50' },
          defaultCard: { id: 'card-1', bank: 'BBVA' },
        },
        {
          id: 'goal-2',
          name: 'Trip',
          kind: 'SAVINGS',
          targetAmount: null,
          currency: 'MXN',
          startDate: '2026-01-01',
          endDate: null,
          fund: null,
          defaultCard: null,
        },
      ],
    });
  });
});

describe('goal query', () => {
  it('returns the goal with the given id', async () => {
    vi.mocked(GoalService.prototype.getGoalById).mockResolvedValue(goalDto());

    const result = await execute<{ goal: { id: string; targetAmount: string } }>(
      'query Goal($id: ID!) { goal(id: $id) { id targetAmount } }',
      { id: 'goal-1' }
    );

    expect(GoalService.prototype.getGoalById).toHaveBeenCalledWith('goal-1');
    expect(result.data?.goal).toEqual({ id: 'goal-1', targetAmount: '$5,000.00' });
  });

  it('returns null when the goal does not exist', async () => {
    vi.mocked(GoalService.prototype.getGoalById).mockResolvedValue(null);

    const result = await execute('query Goal($id: ID!) { goal(id: $id) { id } }', { id: 'missing' });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ goal: null });
  });

  it('exposes the service error code and logs it with the resolver name', async () => {
    vi.mocked(GoalService.prototype.getGoalById).mockRejectedValue(
      new GraphQLError('Goal not found', { extensions: { code: 'GOAL_NOT_FOUND' } })
    );

    const result = await execute('query Goal($id: ID!) { goal(id: $id) { id } }', { id: 'missing' });

    expect(result.errors?.[0]).toMatchObject({
      message: 'Goal not found',
      path: ['goal'],
      extensions: { code: 'GOAL_NOT_FOUND' },
    });
    expect(logger.error).toHaveBeenCalledWith('[goal] Goal not found', expect.objectContaining({ stack: expect.any(String) }));
  });

  it('resolves expenses and reimbursements through the goal loaders', async () => {
    vi.mocked(GoalService.prototype.getGoalById).mockResolvedValue(goalDto());
    const loadExpenses = vi.fn(async (ids: readonly string[]) => ids.map(() => [expenseDto()]));
    const loadReimbursements = vi.fn(async (ids: readonly string[]) =>
      ids.map((): GoalReimbursementDTO[] => [reimbursementDto])
    );
    const context = buildContext({
      loaders: buildLoaders({
        goalExpenses: new DataLoader(loadExpenses),
        goalReimbursements: new DataLoader(loadReimbursements),
      }),
    });

    const result = await execute(
      `query Goal($id: ID!) {
        goal(id: $id) {
          expenses { id total concept }
          reimbursements { id goalId amount receivedOn comment }
        }
      }`,
      { id: 'goal-1' },
      context
    );

    expect(loadExpenses).toHaveBeenCalledWith(['goal-1']);
    expect(loadReimbursements).toHaveBeenCalledWith(['goal-1']);
    expect(result.data).toEqual({
      goal: {
        expenses: [{ id: 'exp-1', total: '$1,234.50', concept: 'Groceries' }],
        reimbursements: [
          { id: 'reimb-1', goalId: 'goal-1', amount: '$250.00', receivedOn: '2026-02-01', comment: 'paid back' },
        ],
      },
    });
  });
});
