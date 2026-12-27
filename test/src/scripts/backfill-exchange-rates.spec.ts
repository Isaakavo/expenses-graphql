import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sequelizeClient } from '../../../src/database/client.js';
import { syncTables } from '../../../src/database/sync-database.js';
import { logger } from '../../../src/logger.js';
import { repriceForeignExpenses } from '../../../src/repository/foreign-expense-reprice.js';

const service = vi.hoisted(() => ({ today: vi.fn(), backfill: vi.fn() }));

vi.mock('dotenv/config', () => ({}));
vi.mock('../../../src/database/client.js', () => ({ sequelizeClient: { close: vi.fn() } }));
vi.mock('../../../src/database/sync-database.js', () => ({ syncTables: vi.fn() }));
vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('../../../src/repository/foreign-expense-reprice.js', () => ({ repriceForeignExpenses: vi.fn() }));
vi.mock('../../../src/service/exchange-rate-service.js', () => ({
  ExchangeRateService: vi.fn(function () {
    return service;
  }),
}));

const usage = 'Backfill failed: Usage: pnpm rates:backfill --from YYYY-MM-DD [--to YYYY-MM-DD]';
const originalArgv = process.argv;
const close = vi.mocked(sequelizeClient.close);
let exit: ReturnType<typeof vi.spyOn>;

const runScript = async (...args: string[]) => {
  process.argv = ['node', 'backfill-exchange-rates.ts', ...args];
  await import('../../../src/scripts/backfill-exchange-rates.js');
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  service.today.mockReturnValue('2026-03-10');
  service.backfill.mockResolvedValue(42);
  vi.mocked(syncTables).mockResolvedValue(undefined);
  vi.mocked(repriceForeignExpenses).mockResolvedValue(undefined);
  close.mockResolvedValue(undefined);
});

afterEach(() => {
  process.argv = originalArgv;
  exit.mockRestore();
});

describe('backfill-exchange-rates script', () => {
  it('backfills the range, reprices foreign expenses and closes the connection', async () => {
    await runScript('--from', '2026-01-01', '--to', '2026-02-01');

    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    expect(syncTables).toHaveBeenCalledWith(sequelizeClient);
    expect(service.backfill).toHaveBeenCalledWith('2026-01-01', '2026-02-01');
    expect(repriceForeignExpenses).toHaveBeenCalledWith(sequelizeClient);
    expect(vi.mocked(repriceForeignExpenses).mock.invocationCallOrder[0]).toBeGreaterThan(
      service.backfill.mock.invocationCallOrder[0]
    );
    expect(logger.info).toHaveBeenCalledWith('Backfill finished: 42 rates cached from 2026-01-01 to 2026-02-01');
    expect(exit).not.toHaveBeenCalled();
  });

  it('backfills up to today when --to is omitted', async () => {
    await runScript('--from', '2026-03-01');

    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    expect(service.backfill).toHaveBeenCalledWith('2026-03-01', '2026-03-10');
  });

  it.each([
    ['--from is missing', []],
    ['--from is not an ISO date', ['--from', '01/03/2026']],
    ['--to is not an ISO date', ['--from', '2026-03-01', '--to', 'tomorrow']],
    ['--from is after --to', ['--from', '2026-03-05', '--to', '2026-03-01']],
  ])('prints the usage and exits when %s', async (_label, args) => {
    await runScript(...args);

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(logger.error).toHaveBeenCalledWith(usage);
    expect(syncTables).not.toHaveBeenCalled();
    expect(service.backfill).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('logs the failure, closes the connection and exits when the backfill fails', async () => {
    service.backfill.mockRejectedValue(new Error('Banxico is down'));

    await runScript('--from', '2026-01-01', '--to', '2026-02-01');

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(logger.error).toHaveBeenCalledWith('Backfill failed: Banxico is down');
    expect(repriceForeignExpenses).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('logs when closing the database fails', async () => {
    close.mockRejectedValue(new Error('already closed'));

    await runScript('--from', '2026-01-01', '--to', '2026-02-01');

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith('Closing the database failed: already closed')
    );
    expect(exit).not.toHaveBeenCalled();
  });
});
