import { randomUUID } from 'crypto';
import { Sequelize } from 'sequelize';
import { associateModels } from '../../../src/models/associations.js';
import { initModels } from '../../../src/models/init-models.js';

export const postgresUrl = process.env.CURRENCY_MIGRATION_TEST_URL;

export const uniqueDbName = (prefix: string) =>
  `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;

export const usePostgresModels = (prefix: string) => {
  const dbName = uniqueDbName(prefix);
  const handle: { db?: Sequelize } = {};
  let admin: Sequelize;

  beforeAll(async () => {
    admin = new Sequelize(postgresUrl, { logging: false });
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.query(`CREATE DATABASE ${dbName}`);
    handle.db = new Sequelize(postgresUrl.replace(/\/[^/]*$/, `/${dbName}`), { logging: false });
    initModels(handle.db);
    associateModels();
  });

  beforeEach(async () => {
    await handle.db.sync({ force: true });
  });

  afterAll(async () => {
    await handle.db?.close();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.close();
  });

  return () => handle.db;
};
