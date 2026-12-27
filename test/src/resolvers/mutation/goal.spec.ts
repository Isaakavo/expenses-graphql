import { GraphQLError } from 'graphql';
import { GoalService } from '../../../../src/service/goal-service.js';
import { logger } from '../../../../src/logger.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { goalDto, reimbursementDto } from '../fixtures.js';

vi.mock('../../../../src/service/goal-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('goal mutations', () => {
  it('createGoal passes the input to the service and returns the adapted goal', async () => {
    vi.mocked(GoalService.prototype.createGoal).mockResolvedValue(goalDto());
    const input = { name: 'Trip', targetAmount: 5000, startDate: '2026-01-01', fundId: 'fund-1' };

    const result = await execute(
      'mutation Create($input: CreateGoalInput!) { createGoal(input: $input) { id targetAmount } }',
      { input }
    );

    expect(GoalService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(GoalService.prototype.createGoal).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ createGoal: { id: 'goal-1', targetAmount: '$5,000.00' } });
  });

  it('createGoal surfaces validation errors with their argument name', async () => {
    vi.mocked(GoalService.prototype.createGoal).mockRejectedValue(
      new GraphQLError('Invalid', { extensions: { code: 'VALIDATION_ERROR', argumentName: 'endDate' } })
    );

    const result = await execute(
      'mutation Create($input: CreateGoalInput!) { createGoal(input: $input) { id } }',
      { input: { name: 'Trip', startDate: '2026-01-01' } }
    );

    expect(result.errors?.[0].extensions).toMatchObject({ code: 'VALIDATION_ERROR', argumentName: 'endDate' });
    expect(logger.error).toHaveBeenCalledWith('[createGoal] Invalid', expect.anything());
  });

  it('updateGoal passes the input to the service', async () => {
    vi.mocked(GoalService.prototype.updateGoal).mockResolvedValue(goalDto({ name: 'Renamed' }));
    const input = { id: 'goal-1', name: 'Renamed', startDate: '2026-01-01' };

    const result = await execute(
      'mutation Update($input: UpdateGoalInput!) { updateGoal(input: $input) { id name } }',
      { input }
    );

    expect(GoalService.prototype.updateGoal).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ updateGoal: { id: 'goal-1', name: 'Renamed' } });
  });

  it('closeGoal passes the input to the service', async () => {
    vi.mocked(GoalService.prototype.closeGoal).mockResolvedValue(goalDto({ endDate: '2026-04-01' }));
    const input = { id: 'goal-1', endDate: '2026-04-01' };

    const result = await execute(
      'mutation Close($input: CloseGoalInput!) { closeGoal(input: $input) { id endDate } }',
      { input }
    );

    expect(GoalService.prototype.closeGoal).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ closeGoal: { id: 'goal-1', endDate: '2026-04-01' } });
  });

  it('deleteGoal returns the service result', async () => {
    vi.mocked(GoalService.prototype.deleteGoal).mockResolvedValue(true);

    const result = await execute('mutation Delete($id: ID!) { deleteGoal(id: $id) }', { id: 'goal-1' });

    expect(GoalService.prototype.deleteGoal).toHaveBeenCalledWith('goal-1');
    expect(result.data).toEqual({ deleteGoal: true });
  });

  it('addGoalReimbursement returns the formatted reimbursement', async () => {
    vi.mocked(GoalService.prototype.addReimbursement).mockResolvedValue(reimbursementDto);
    const input = { goalId: 'goal-1', amount: 250, receivedOn: '2026-02-01', comment: 'paid back' };

    const result = await execute(
      'mutation Add($input: AddGoalReimbursementInput!) { addGoalReimbursement(input: $input) { id amount } }',
      { input }
    );

    expect(GoalService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(GoalService.prototype.addReimbursement).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ addGoalReimbursement: { id: 'reimb-1', amount: '$250.00' } });
  });

  it('updateGoalReimbursement returns the formatted reimbursement', async () => {
    vi.mocked(GoalService.prototype.updateReimbursement).mockResolvedValue({ ...reimbursementDto, amount: 1000.1 });
    const input = { id: 'reimb-1', amount: 1000.1, receivedOn: '2026-02-01' };

    const result = await execute(
      'mutation Update($input: UpdateGoalReimbursementInput!) { updateGoalReimbursement(input: $input) { id amount } }',
      { input }
    );

    expect(GoalService.prototype.updateReimbursement).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ updateGoalReimbursement: { id: 'reimb-1', amount: '$1,000.10' } });
  });

  it('deleteGoalReimbursement returns the service result', async () => {
    vi.mocked(GoalService.prototype.deleteReimbursement).mockResolvedValue(false);

    const result = await execute('mutation Delete($id: ID!) { deleteGoalReimbursement(id: $id) }', { id: 'reimb-1' });

    expect(GoalService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(GoalService.prototype.deleteReimbursement).toHaveBeenCalledWith('reimb-1');
    expect(result.data).toEqual({ deleteGoalReimbursement: false });
  });
});
