import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { transports } from 'winston';

const loadLogger = async () => (await import('../../src/logger.js')).logger;

const consoleTransports = async () =>
  (await loadLogger()).transports.filter(
    (transport): transport is transports.ConsoleTransportInstance =>
      transport instanceof transports.Console
  );

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('logger', () => {
  it('writes errors and everything else to separate files', async () => {
    const files = (await loadLogger()).transports.filter(
      (transport): transport is transports.FileTransportInstance =>
        transport instanceof transports.File
    );

    expect(files.map(({ filename, level }) => ({ filename, level }))).toEqual([
      { filename: 'error.log', level: 'error' },
      { filename: 'combined.log', level: undefined },
    ]);
  });

  it('logs to the console on stdout when it serves the GraphQL API', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('MCP_USER_ID', '');

    const consoles = await consoleTransports();

    expect(consoles).toHaveLength(1);
    expect(consoles[0].stderrLevels).toEqual({});
  });

  it('sends every console level to stderr when it serves MCP over stdio', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('MCP_USER_ID', 'user-1');

    const consoles = await consoleTransports();

    expect(Object.keys(consoles[0].stderrLevels).sort()).toEqual(
      ['debug', 'error', 'http', 'info', 'silly', 'verbose', 'warn']
    );
  });

  it('keeps the console when NODE_ENV is production so Fly collects the logs', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    expect(await consoleTransports()).toHaveLength(1);
  });

  it('prints plain lines in production and colored lines elsewhere', async () => {
    const renderedLine = async (nodeEnv: string) => {
      vi.resetModules();
      vi.stubEnv('NODE_ENV', nodeEnv);
      const [transport] = await consoleTransports();
      const info = transport.format.transform({
        level: 'info',
        message: 'hello %s',
        [Symbol.for('level')]: 'info',
        [Symbol.for('splat')]: ['world'],
      });
      return info && info[Symbol.for('message')];
    };

    const plain = await renderedLine('production');
    const colored = await renderedLine('development');

    expect(plain).toMatch(/^\[.+\] info: hello world$/);
    expect(colored).toContain('\u001b[');
    expect(colored).toMatch(/hello world$/);
  });
});
