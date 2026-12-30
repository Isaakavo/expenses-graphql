import { BankConnectionRepository } from '../../../src/repository/bank-connection-repository.js';
import { BankSyncRequestRepository } from '../../../src/repository/bank-sync-request-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const connections = new BankConnectionRepository('user-a');
const owner = new BankSyncRequestRepository('user-a');
const stranger = new BankSyncRequestRepository('user-b');

const sealed = {
  credentialCiphertext: 'cipher',
  credentialIv: 'iv',
  credentialAuthTag: 'tag',
  keyVersion: 1,
  importStartDate: '2026-12-01',
  status: 'ACTIVE' as const,
};

describe('BankSyncRequestRepository', () => {
  useSqliteModels();

  const connect = () => connections.create(sealed);

  it('records fetches and counts them by kind for the user', async () => {
    const connection = await connect();
    const earlier = new Date('2026-12-29T00:00:00Z');
    await owner.create({
      connectionId: connection.id,
      kind: 'DAILY',
      requestedAt: new Date('2026-12-28T00:00:00Z'),
      httpStatus: 200,
    });
    await owner.create({
      connectionId: connection.id,
      kind: 'MANUAL',
      requestedAt: new Date('2026-12-30T12:00:00Z'),
    });
    await owner.create({
      connectionId: connection.id,
      kind: 'MANUAL',
      requestedAt: new Date('2026-12-30T13:00:00Z'),
      httpStatus: 200,
    });

    expect((await owner.listSince(earlier)).map((row) => row.kind)).toEqual(['MANUAL', 'MANUAL']);
    await expect(owner.countKindSince('MANUAL', earlier)).resolves.toBe(2);
    await expect(owner.countKindSince('DAILY', earlier)).resolves.toBe(0);
    await expect(stranger.listSince(earlier)).resolves.toEqual([]);
    await expect(stranger.countKindSince('MANUAL', earlier)).resolves.toBe(0);
    await expect(owner.countSince(earlier)).resolves.toBe(2);
    await expect(stranger.countSince(earlier)).resolves.toBe(0);
  });

  it('returns the latest request of a kind and updates the status for the owner', async () => {
    const connection = await connect();
    await owner.create({
      connectionId: connection.id,
      kind: 'MANUAL',
      requestedAt: new Date('2026-12-30T10:00:00Z'),
    });
    const latest = await owner.create({
      connectionId: connection.id,
      kind: 'MANUAL',
      requestedAt: new Date('2026-12-30T11:00:00Z'),
    });

    await expect(owner.lastOfKind('MANUAL')).resolves.toMatchObject({ id: latest.id });
    await expect(owner.lastOfKind('BACKFILL')).resolves.toBeNull();
    await expect(stranger.lastOfKind('MANUAL')).resolves.toBeNull();
    await expect(stranger.updateHttpStatus(latest.id, 200)).resolves.toBeNull();
    await expect(owner.updateHttpStatus(latest.id, 403)).resolves.toMatchObject({ httpStatus: 403 });
  });
});
