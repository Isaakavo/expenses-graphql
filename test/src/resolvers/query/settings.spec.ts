import { UserSettingsService } from '../../../../src/service/user-settings-service.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/service/user-settings-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('userSettings query', () => {
  it('returns the settings of the user', async () => {
    vi.mocked(UserSettingsService.prototype.getSettings).mockResolvedValue({ defaultCurrency: CurrencyCode.USD });

    const result = await execute('{ userSettings { defaultCurrency } }');

    expect(UserSettingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({ userSettings: { defaultCurrency: 'USD' } });
  });
});
