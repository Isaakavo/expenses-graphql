import { Transaction } from 'sequelize';
import { CategorySettings } from '../../../src/models/category-settings.js';
import { Category } from '../../../src/models/category.js';
import { CategorySettingsRepository } from '../../../src/repository/category-settings-repository.js';
import { postgresUrl, usePostgresModels } from './postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const foodId = '33333333-3333-4333-8333-333333333333';
const carId = '44444444-4444-4444-8444-444444444444';

describe.skipIf(!postgresUrl)('CategorySettingsRepository on Postgres', () => {
  const db = usePostgresModels('category_settings_repository_test');
  let repoA: CategorySettingsRepository;
  let repoB: CategorySettingsRepository;

  beforeEach(async () => {
    await Category.bulkCreate([
      { id: foodId, userId: null, name: 'Food' },
      { id: carId, userId: userA, name: 'Car' },
    ]);
    repoA = new CategorySettingsRepository(userA, db());
    repoB = new CategorySettingsRepository(userB, db());
  });

  afterEach(() => vi.restoreAllMocks());

  it('creates a setting for its own user whatever userId is passed', async () => {
    const created = await repoA.createCategorySetting({
      categoryId: foodId,
      percentage: 0.3,
      userId: userB,
    });

    expect(created.userId).toBe(userA);
    expect(await CategorySettings.count({ where: { userId: userB } })).toBe(0);
  });

  it('lists only the settings of the user, with their category', async () => {
    await repoA.createCategorySetting({ categoryId: foodId, percentage: 0.3 });
    await repoB.createCategorySetting({ categoryId: carId, percentage: 0.5 });

    const settings = await repoA.getCategorySettings();

    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({ userId: userA, categoryId: foodId });
    expect(Number(settings[0].percentage)).toBe(0.3);
    expect(settings[0].category).toMatchObject({ id: foodId, name: 'Food' });
  });

  it('gets a setting by id only for its owner', async () => {
    const created = await repoA.createCategorySetting({ categoryId: carId, percentage: 0.2 });

    const setting = await repoA.getCategorySettingByPk(created.id);

    expect(setting).toMatchObject({ id: created.id, userId: userA });
    expect(setting.category.name).toBe('Car');
    await expect(repoB.getCategorySettingByPk(created.id)).resolves.toBeNull();
  });

  it('updates the percentage of its own setting and returns it', async () => {
    const created = await repoA.createCategorySetting({ categoryId: foodId, percentage: 0.3 });
    const update = vi.spyOn(CategorySettings, 'update');

    const updated = await repoA.updateCategorySetting(created.id, 0.45);

    expect(Number(updated.percentage)).toBe(0.45);
    expect(update).toHaveBeenCalledWith(
      { percentage: 0.45 },
      expect.objectContaining({ where: { userId: userA, id: created.id }, returning: true })
    );
  });

  it('rereads the updated setting inside the same transaction', async () => {
    const created = await repoA.createCategorySetting({ categoryId: foodId, percentage: 0.3 });
    const findOne = vi.spyOn(CategorySettings, 'findOne');
    let used: Transaction | undefined;

    const updated = await db().transaction((transaction) => {
      used = transaction;
      return repoA.updateCategorySetting(created.id, 0.6, { transaction });
    });

    expect(Number(updated.percentage)).toBe(0.6);
    expect(findOne).toHaveBeenCalledWith(expect.objectContaining({ transaction: used }));
  });

  it('does not update the setting of another user', async () => {
    const created = await repoA.createCategorySetting({ categoryId: foodId, percentage: 0.3 });

    await expect(repoB.updateCategorySetting(created.id, 0.9)).rejects.toThrow(
      'Category setting id not found'
    );
    expect(Number((await CategorySettings.findByPk(created.id)).percentage)).toBe(0.3);
  });

  it('deletes only its own setting', async () => {
    const created = await repoA.createCategorySetting({ categoryId: foodId, percentage: 0.3 });

    expect(await repoB.deleteCategorySetting(created.id)).toBe(0);
    expect(await repoA.deleteCategorySetting(created.id)).toBe(1);
    expect(await CategorySettings.count()).toBe(0);
  });
});
