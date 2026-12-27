import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sequelizeClient } from '../../../../src/database/client.js';
import { SavingsService } from '../../../../src/service/savings-service.js';
import { registerSavingsTools } from '../../../../src/mcp/tools/savings-tools.js';
import { SavingsDirection, SavingsMovementKind } from '../../../../src/generated/graphql.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

const service = vi.hoisted(() => ({
  getFunds: vi.fn(),
  getSummary: vi.fn(),
  getLedger: vi.fn(),
  todayIso: vi.fn(),
  addMovement: vi.fn(),
  transfer: vi.fn(),
  reconcile: vi.fn(),
}));

vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../../src/service/savings-service.js', () => ({
  SavingsService: vi.fn(function () {
    return service;
  }),
}));
vi.mock('../../../../src/adapters/goal-adapter.js', () => ({
  adaptSavingsFund: (fund: { id: string }) => ({ id: fund.id, adapted: 'fund' }),
}));
vi.mock('../../../../src/adapters/savings-adapter.js', () => ({
  adaptSavingsMovement: (movement: { id: string }, today: string) => ({ id: movement.id, today }),
  adaptSavingsSummary: (summary: { balance: number }) => ({ balance: `${summary.balance}`, adapted: 'summary' }),
}));

const userId = 'user-1';
const today = '2026-03-10';
const connect = () => connectTools((server) => registerSavingsTools(server, userId));

beforeEach(() => {
  vi.clearAllMocks();
  service.todayIso.mockReturnValue(today);
});

describe('list-savings-funds', () => {
  it('returns each fund with its own summary, read in order', async () => {
    service.getFunds.mockResolvedValue([{ id: 'f1' }, { id: 'f2' }]);
    service.getSummary.mockImplementation(async (fundId: string) =>
      fundId === 'f1' ? { balance: 100 } : null
    );
    const client = await connect();

    const result = await client.callTool({ name: 'list-savings-funds', arguments: {} });

    expect(SavingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.getFunds).toHaveBeenCalledWith(false);
    expect(service.getSummary.mock.calls).toEqual([['f1'], ['f2']]);
    expect(resultJson(result)).toEqual([
      { id: 'f1', adapted: 'fund', summary: { balance: '100', adapted: 'summary' } },
      { id: 'f2', adapted: 'fund', summary: null },
    ]);
  });

  it('includes archived funds only when asked', async () => {
    service.getFunds.mockResolvedValue([]);
    const client = await connect();

    const result = await client.callTool({ name: 'list-savings-funds', arguments: { includeArchived: true } });

    expect(service.getFunds).toHaveBeenCalledWith(true);
    expect(resultJson(result)).toEqual([]);
  });

  it('returns the service error message', async () => {
    service.getFunds.mockResolvedValue([{ id: 'f1' }]);
    service.getSummary.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'list-savings-funds', arguments: {} });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });
});

describe('get-savings-ledger', () => {
  it('returns the fund and its movements adapted against today', async () => {
    service.getLedger.mockResolvedValue({ fund: { id: 'f1' }, movements: [{ id: 'm1' }, { id: 'm2' }] });
    const client = await connect();

    const result = await client.callTool({ name: 'get-savings-ledger', arguments: { fundId: 'f1' } });

    expect(service.getLedger).toHaveBeenCalledWith('f1');
    expect(resultJson(result)).toEqual({
      fund: { id: 'f1', adapted: 'fund' },
      movements: [
        { id: 'm1', today },
        { id: 'm2', today },
      ],
    });
  });

  it('returns the service error message', async () => {
    service.getLedger.mockRejectedValue(new Error('Savings fund not found'));
    const client = await connect();

    const result = await client.callTool({ name: 'get-savings-ledger', arguments: { fundId: 'f9' } });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Savings fund not found');
  });
});

describe('add-savings-movement', () => {
  const input = {
    fundId: 'f1',
    kind: SavingsMovementKind.ADJUSTMENT,
    direction: SavingsDirection.OUT,
    amount: 75.25,
    date: '2026-03-09',
    comment: 'bank fee',
  };

  it('records the movement and returns it adapted', async () => {
    service.addMovement.mockResolvedValue({ id: 'm1' });
    const client = await connect();

    const result = await client.callTool({ name: 'add-savings-movement', arguments: input });

    expect(SavingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.addMovement).toHaveBeenCalledWith(input);
    expect(resultJson(result)).toEqual({ id: 'm1', today });
  });

  it('rejects an unknown movement kind', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'add-savings-movement',
      arguments: { ...input, kind: 'GIFT' },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(service.addMovement).not.toHaveBeenCalled();
  });

  it('returns the service error message', async () => {
    service.addMovement.mockRejectedValue(new Error('direction is required'));
    const client = await connect();

    const result = await client.callTool({ name: 'add-savings-movement', arguments: input });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: direction is required');
  });
});

describe('transfer-savings', () => {
  const input = { fromFundId: 'f1', toFundId: 'f2', amount: 100, toAmount: 5.8, date: '2026-03-09' };

  it('returns both legs of the transfer adapted', async () => {
    service.transfer.mockResolvedValue([{ id: 'out' }, { id: 'in' }]);
    const client = await connect();

    const result = await client.callTool({ name: 'transfer-savings', arguments: input });

    expect(service.transfer).toHaveBeenCalledWith(input);
    expect(resultJson(result)).toEqual([
      { id: 'out', today },
      { id: 'in', today },
    ]);
  });

  it('returns the service error message', async () => {
    service.transfer.mockRejectedValue(new Error('Funds must differ'));
    const client = await connect();

    const result = await client.callTool({ name: 'transfer-savings', arguments: input });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Funds must differ');
  });
});

describe('reconcile-savings-fund', () => {
  const input = { fundId: 'f1', actualBalance: 1200, kind: SavingsMovementKind.INTEREST };

  it('returns the movement that closes the difference', async () => {
    service.reconcile.mockResolvedValue({ id: 'm1' });
    const client = await connect();

    const result = await client.callTool({ name: 'reconcile-savings-fund', arguments: input });

    expect(SavingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.reconcile).toHaveBeenCalledWith(input);
    expect(resultJson(result)).toEqual({ id: 'm1', today });
  });

  it('says so when the balance already matches', async () => {
    service.reconcile.mockResolvedValue(null);
    const client = await connect();

    const result = await client.callTool({ name: 'reconcile-savings-fund', arguments: input });

    expect(result.isError).toBeUndefined();
    expect(resultJson(result)).toBe('The balance already matches');
  });

  it('accepts only INTEREST or ADJUSTMENT', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'reconcile-savings-fund',
      arguments: { ...input, kind: SavingsMovementKind.DEPOSIT },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(service.reconcile).not.toHaveBeenCalled();
  });

  it('returns the service error message', async () => {
    service.reconcile.mockRejectedValue(new Error('Interest needs a higher balance'));
    const client = await connect();

    const result = await client.callTool({ name: 'reconcile-savings-fund', arguments: input });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Interest needs a higher balance');
  });
});
