import { describe, it, expect, vi } from 'vitest';
import { createMcpServer } from '../../../src/mcp/server.js';
import { connectClient } from './mcp-test-client.js';

vi.mock('../../../src/database/client.js', () => ({ sequelizeClient: {} }));

describe('createMcpServer', () => {
  it('identifies itself as expenses-api', async () => {
    const client = await connectClient(createMcpServer('user-1'));

    expect(client.getServerVersion()).toMatchObject({ name: 'expenses-api', version: '1.0.0' });
  });

  it('registers every tool of every area', async () => {
    const client = await connectClient(createMcpServer('user-1'));

    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'add-goal-reimbursement',
      'add-savings-movement',
      'bank-inbox-count',
      'create-expense',
      'create-income',
      'delete-expense',
      'delete-income',
      'expenses-by-category',
      'get-bank-connection',
      'get-exchange-rate',
      'get-expense',
      'get-savings-ledger',
      'incomes-with-expenses',
      'list-bank-inbox',
      'list-cards',
      'list-categories',
      'list-expenses',
      'list-goals',
      'list-incomes',
      'list-periods',
      'list-savings-funds',
      'reconcile-savings-fund',
      'transfer-savings',
      'update-expense',
    ]);
  });
});
