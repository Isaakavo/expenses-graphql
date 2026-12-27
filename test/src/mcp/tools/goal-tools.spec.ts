import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sequelizeClient } from '../../../../src/database/client.js';
import { GoalService } from '../../../../src/service/goal-service.js';
import { registerGoalTools } from '../../../../src/mcp/tools/goal-tools.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

const service = vi.hoisted(() => ({
  getGoals: vi.fn(),
  getReimbursementsGroupedByGoalIds: vi.fn(),
  addReimbursement: vi.fn(),
}));

vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../../src/service/goal-service.js', () => ({
  GoalService: vi.fn(function () {
    return service;
  }),
}));
vi.mock('../../../../src/adapters/goal-adapter.js', () => ({
  adaptGoal: (goal: { id: string; name: string }) => ({ id: goal.id, name: goal.name, adapted: 'goal' }),
  adaptGoalReimbursement: (reimbursement: { id: string }) => ({ id: reimbursement.id, adapted: 'reimbursement' }),
}));

const userId = 'user-1';
const connect = () => connectTools((server) => registerGoalTools(server, userId));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('list-goals', () => {
  it('attaches the reimbursements of each goal in order', async () => {
    service.getGoals.mockResolvedValue([
      { id: 'g1', name: 'Trip' },
      { id: 'g2', name: 'Concert' },
    ]);
    service.getReimbursementsGroupedByGoalIds.mockResolvedValue([[], [{ id: 'r1' }, { id: 'r2' }]]);
    const client = await connect();

    const result = await client.callTool({ name: 'list-goals' });

    expect(GoalService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.getReimbursementsGroupedByGoalIds).toHaveBeenCalledWith(['g1', 'g2']);
    expect(resultJson(result)).toEqual([
      { id: 'g1', name: 'Trip', adapted: 'goal', reimbursements: [] },
      {
        id: 'g2',
        name: 'Concert',
        adapted: 'goal',
        reimbursements: [
          { id: 'r1', adapted: 'reimbursement' },
          { id: 'r2', adapted: 'reimbursement' },
        ],
      },
    ]);
  });

  it('returns an error response when the goals cannot be read', async () => {
    service.getGoals.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'list-goals' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
    expect(service.getReimbursementsGroupedByGoalIds).not.toHaveBeenCalled();
  });
});

describe('add-goal-reimbursement', () => {
  const input = { goalId: 'g2', amount: 250.5, receivedOn: '2026-04-01', comment: 'Ana' };

  it('records the reimbursement and returns it adapted', async () => {
    service.addReimbursement.mockResolvedValue({ id: 'r9' });
    const client = await connect();

    const result = await client.callTool({ name: 'add-goal-reimbursement', arguments: input });

    expect(GoalService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.addReimbursement).toHaveBeenCalledWith(input);
    expect(resultJson(result)).toEqual({ id: 'r9', adapted: 'reimbursement' });
  });

  it('rejects a non-positive amount before reaching the service', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'add-goal-reimbursement',
      arguments: { ...input, amount: 0 },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(service.addReimbursement).not.toHaveBeenCalled();
  });

  it('returns the service error message', async () => {
    service.addReimbursement.mockRejectedValue(new Error('Goal is not reimbursable'));
    const client = await connect();

    const result = await client.callTool({ name: 'add-goal-reimbursement', arguments: input });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Goal is not reimbursable');
  });
});
