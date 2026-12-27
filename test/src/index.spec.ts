import { ApolloServer } from '@apollo/server';
import { StartStandaloneServerOptions } from '@apollo/server/standalone';
import { IncomingMessage, ServerResponse } from 'http';
import { GraphQLError } from 'graphql';
import { Sequelize } from 'sequelize';

const { startStandaloneServer, syncTables, resolverUser, createLoaders, sequelizeClient } =
  vi.hoisted(() => ({
    startStandaloneServer: vi.fn(),
    syncTables: vi.fn(),
    resolverUser: vi.fn(),
    createLoaders: vi.fn(),
    sequelizeClient: { name: 'sequelize-client' },
  }));

vi.mock('@apollo/server/standalone', () => ({ startStandaloneServer }));
vi.mock('../../src/database/sync-database.js', () => ({ syncTables }));
vi.mock('../../src/database/client.js', () => ({ sequelizeClient }));
vi.mock('../../src/auth/resolve-user.js', () => ({ resolverUser }));
vi.mock('../../src/loaders/index.js', () => ({ createLoaders }));
vi.mock('../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { logger } from '../../src/logger.js';
import { Context } from '../../src/index.js';

type ServerOptions = StartStandaloneServerOptions<Context> & {
  listen: { port: number };
};

const originalEnv = process.env.NODE_ENV;

const startIndex = async () => {
  vi.resetModules();
  await import('../../src/index.js');
};

const serverOptions = async () => {
  await startIndex();
  await vi.waitFor(() => expect(startStandaloneServer).toHaveBeenCalled());
  return startStandaloneServer.mock.calls[0][1] as ServerOptions;
};

const buildContext = (options: ServerOptions, req: IncomingMessage) =>
  options.context({ req, res: {} as ServerResponse });

beforeEach(() => {
  vi.clearAllMocks();
  syncTables.mockResolvedValue(undefined);
  startStandaloneServer.mockResolvedValue({ url: 'http://localhost:4000/' });
});

afterEach(() => {
  process.env.NODE_ENV = originalEnv;
});

describe('server startup', () => {
  it('syncs the tables, serves the schema on port 4000 and logs the url', async () => {
    process.env.NODE_ENV = 'development';

    const options = await serverOptions();

    expect(syncTables).toHaveBeenCalledWith(sequelizeClient);
    expect(startStandaloneServer.mock.calls[0][0]).toBeInstanceOf(ApolloServer);
    expect(syncTables.mock.invocationCallOrder[0]).toBeLessThan(
      startStandaloneServer.mock.invocationCallOrder[0]
    );
    expect(options.listen).toEqual({ port: 4000 });
    await vi.waitFor(() =>
      expect(logger.info).toHaveBeenCalledWith('Server ready at: http://localhost:4000/')
    );
  });

  it('listens on port 3000 in production', async () => {
    process.env.NODE_ENV = 'production';

    const options = await serverOptions();

    expect(options.listen).toEqual({ port: 3000 });
  });

  it('logs and exits with code 1 when startup fails', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const failure = new Error('database down');
    syncTables.mockRejectedValueOnce(failure);

    await startIndex();

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(logger.error).toHaveBeenCalledWith('Failed to start server', failure);
    expect(startStandaloneServer).not.toHaveBeenCalled();
    exit.mockRestore();
  });
});

describe('request context', () => {
  const req = { headers: { 'x-session-key': 'token-1' } } as unknown as IncomingMessage;

  it('builds the context for the resolved user with loaders scoped to that user', async () => {
    const user = { userId: 'user-1' };
    const loaders = { goalExpenses: 'loader' };
    resolverUser.mockResolvedValue(user);
    createLoaders.mockReturnValue(loaders);
    const options = await serverOptions();

    const { instance } = await import('../../src/auth/axios-instance.js');

    const context = await buildContext(options, req);

    expect(context.axiosClient).toBe(instance);
    expect(resolverUser).toHaveBeenCalledWith(req);
    expect(createLoaders).toHaveBeenCalledWith('user-1', sequelizeClient);
    expect(context.sequelizeClient).toBe(sequelizeClient as unknown as Sequelize);
    expect(context.user).toBe(user);
    expect(context.loaders).toBe(loaders);
  });

  it('logs the extensions of a GraphQLError and rethrows it', async () => {
    const error = new GraphQLError('jwt expired', { extensions: { code: 'EXPIRED_JWT' } });
    resolverUser.mockRejectedValueOnce(error);
    const options = await serverOptions();

    await expect(buildContext(options, req)).rejects.toBe(error);
    expect(logger.error).toHaveBeenCalledWith('Graphql Error: jwt expired %j', {
      code: 'EXPIRED_JWT',
    });
    expect(createLoaders).not.toHaveBeenCalled();
  });

  it('logs any other error and rethrows it', async () => {
    const error = new Error('Invalid kid found');
    resolverUser.mockRejectedValueOnce(error);
    const options = await serverOptions();

    await expect(buildContext(options, req)).rejects.toBe(error);
    expect(logger.error).toHaveBeenCalledWith(error);
  });
});
