import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sequelizeClient } from '../../../../src/database/client.js';
import { CategoryService } from '../../../../src/service/category-service.js';
import { registerCategoryTools } from '../../../../src/mcp/tools/category-tools.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

const service = vi.hoisted(() => ({ getCategoryList: vi.fn() }));

vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../../src/service/category-service.js', () => ({
  CategoryService: vi.fn(function () {
    return service;
  }),
}));

const userId = 'user-1';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('list-categories', () => {
  it('returns the category list of the user', async () => {
    const categories = [{ id: 'c1', name: 'Food', subCategories: [{ id: 's1', name: 'Groceries' }] }];
    service.getCategoryList.mockResolvedValue(categories);
    const client = await connectTools((server) => registerCategoryTools(server, userId));

    const result = await client.callTool({ name: 'list-categories' });

    expect(CategoryService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(resultJson(result)).toEqual(categories);
  });

  it('returns an error response when the service fails', async () => {
    service.getCategoryList.mockRejectedValue(new Error('boom'));
    const client = await connectTools((server) => registerCategoryTools(server, userId));

    const result = await client.callTool({ name: 'list-categories' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });
});
