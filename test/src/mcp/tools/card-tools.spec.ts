import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Card } from '../../../../src/models/index.js';
import { registerCardTools } from '../../../../src/mcp/tools/card-tools.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

vi.mock('../../../../src/models/index.js', () => ({ Card: { findAll: vi.fn() } }));
vi.mock('../../../../src/adapters/income-adapter.js', () => ({
  adaptCard: (card: { id: number; alias: string }) => ({ id: String(card.id), alias: card.alias }),
}));

const userId = 'user-1';
const findAll = vi.mocked(Card.findAll);

beforeEach(() => {
  findAll.mockReset();
});

describe('list-cards', () => {
  it('lists the cards of the user through the card adapter', async () => {
    findAll.mockResolvedValue([{ id: 7, alias: 'Nu' }] as unknown as Card[]);
    const client = await connectTools((server) => registerCardTools(server, userId));

    const result = await client.callTool({ name: 'list-cards' });

    expect(findAll).toHaveBeenCalledWith({ where: { userId } });
    expect(result.isError).toBeUndefined();
    expect(resultJson(result)).toEqual([{ id: '7', alias: 'Nu' }]);
  });

  it('returns an error response when the query fails', async () => {
    findAll.mockRejectedValue(new Error('connection lost'));
    const client = await connectTools((server) => registerCardTools(server, userId));

    const result = await client.callTool({ name: 'list-cards' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: connection lost');
  });
});
