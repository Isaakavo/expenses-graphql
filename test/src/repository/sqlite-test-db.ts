import { Sequelize } from 'sequelize';
import { associateModels } from '../../../src/models/associations.js';
import { initModels } from '../../../src/models/init-models.js';

export const useSqliteModels = () => {
  const handle: { db?: Sequelize } = {};

  beforeEach(async () => {
    handle.db = new Sequelize('sqlite::memory:', { logging: false });
    initModels(handle.db);
    associateModels();
    await handle.db.sync({ force: true });
  });

  afterEach(async () => {
    await handle.db.close();
  });

  return () => handle.db;
};
