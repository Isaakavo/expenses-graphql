import { UserSettingsService } from '../../../../src/service/user-settings-service.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/service/user-settings-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('updateUserSettings mutation', () => {
  it('stores the default currency for the user', async () => {
    vi.mocked(UserSettingsService.prototype.updateSettings).mockResolvedValue({ defaultCurrency: CurrencyCode.USD });

    const result = await execute(
      'mutation Update($input: UpdateUserSettingsInput!) { updateUserSettings(input: $input) { defaultCurrency } }',
      { input: { defaultCurrency: 'USD' } }
    );

    expect(UserSettingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(UserSettingsService.prototype.updateSettings).toHaveBeenCalledWith({ defaultCurrency: 'USD' });
    expect(result.data).toEqual({ updateUserSettings: { defaultCurrency: 'USD' } });
  });
});
