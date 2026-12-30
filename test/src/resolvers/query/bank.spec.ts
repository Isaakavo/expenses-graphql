import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('bankConnection query', () => {
  useSqliteModels();

  it('returns null when the user has not connected a bank', async () => {
    const result = await execute('query { bankConnection { status } }');
    expect(result.errors).toBeUndefined();
    expect(result.data?.bankConnection).toBeNull();
  });
});
