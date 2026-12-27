import { describe, it, expect, vi, afterEach } from 'vitest';

type WithOptions = { options: { logging: unknown } };

const loadClient = async () => {
  vi.resetModules();
  return (await import('../../../src/database/client.js')).sequelizeClient;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('sequelizeClient', () => {
  it('connects through DATABASE_URL in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DATABASE_URL', 'postgres://prod-user:secret@prod-host:6543/prod_db');

    const client = await loadClient();

    expect(client.getDialect()).toBe('postgres');
    expect(client.config).toMatchObject({
      host: 'prod-host',
      port: '6543',
      username: 'prod-user',
      database: 'prod_db',
    });
    expect((client as unknown as WithOptions).options.logging).toBe(false);
  });

  it('connects through the DB_* variables outside production', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DB_HOST', 'local-host');
    vi.stubEnv('DB_PORT', '5433');
    vi.stubEnv('DB_USER', 'local-user');
    vi.stubEnv('DB_PASSWORD', 'local-pass');
    vi.stubEnv('DB_NAME', 'local_db');

    const client = await loadClient();

    expect(client.getDialect()).toBe('postgres');
    expect(client.config).toMatchObject({
      host: 'local-host',
      port: 5433,
      username: 'local-user',
      password: 'local-pass',
      database: 'local_db',
    });
    expect((client as unknown as WithOptions).options.logging).toBe(false);
  });
});
