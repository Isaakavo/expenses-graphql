import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { sequelizeClient } from '../../../src/database/client.js';
import { syncTables } from '../../../src/database/sync-database.js';
import { logger } from '../../../src/logger.js';
import { createMcpServer } from '../../../src/mcp/server.js';

const connect = vi.hoisted(() => vi.fn());

vi.mock('@modelcontextprotocol/sdk/server/stdio.js', () => ({
  StdioServerTransport: vi.fn(function () {
    return { kind: 'stdio' };
  }),
}));
vi.mock('../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../src/database/sync-database.js', () => ({ syncTables: vi.fn() }));
vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('../../../src/mcp/server.js', () => ({
  createMcpServer: vi.fn(() => ({ connect })),
}));

const startServer = () => import('../../../src/mcp/index.js');

let exit: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  vi.mocked(syncTables).mockResolvedValue(undefined);
  connect.mockResolvedValue(undefined);
});

afterEach(() => {
  exit.mockRestore();
  vi.unstubAllEnvs();
});

describe('MCP entry point', () => {
  it('syncs the tables and serves the user over stdio', async () => {
    vi.stubEnv('MCP_USER_ID', 'user-1');

    await startServer();

    await vi.waitFor(() => expect(logger.info).toHaveBeenCalledWith('MCP server started'));
    expect(syncTables).toHaveBeenCalledWith(sequelizeClient);
    expect(createMcpServer).toHaveBeenCalledWith('user-1');
    expect(connect).toHaveBeenCalledWith(vi.mocked(StdioServerTransport).mock.results[0].value);
    expect(vi.mocked(syncTables).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(createMcpServer).mock.invocationCallOrder[0]
    );
    expect(exit).not.toHaveBeenCalled();
  });

  it('exits with an error when MCP_USER_ID is missing', async () => {
    vi.stubEnv('MCP_USER_ID', '');

    await startServer();

    expect(logger.error).toHaveBeenCalledWith('MCP_USER_ID environment variable is required');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('logs and exits when the server cannot start', async () => {
    vi.stubEnv('MCP_USER_ID', 'user-1');
    vi.mocked(syncTables).mockRejectedValue(new Error('database unreachable'));

    await startServer();

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(logger.error).toHaveBeenCalledWith('Failed to start MCP server: database unreachable');
    expect(createMcpServer).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
