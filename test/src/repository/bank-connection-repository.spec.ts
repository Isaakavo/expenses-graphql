import { BankConnection } from '../../../src/models/bank-connection.js';
import { BankConnectionRepository } from '../../../src/repository/bank-connection-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const owner = new BankConnectionRepository('user-a');
const stranger = new BankConnectionRepository('user-b');

const sealed = {
  credentialCiphertext: 'cipher',
  credentialIv: 'iv',
  credentialAuthTag: 'tag',
  keyVersion: 1,
  importStartDate: '2026-12-01',
  status: 'ACTIVE' as const,
};

describe('BankConnectionRepository', () => {
  useSqliteModels();

  it('creates and finds the live connection of the user', async () => {
    const created = await owner.create(sealed);

    await expect(owner.findLive()).resolves.toMatchObject({ id: created.id, userId: 'user-a' });
    await expect(owner.find(created.id)).resolves.toMatchObject({ status: 'ACTIVE' });
    await expect(stranger.findLive()).resolves.toBeNull();
    await expect(stranger.find(created.id)).resolves.toBeNull();
  });

  it('ignores a revoked connection when looking up the live one', async () => {
    const created = await owner.create({ ...sealed, status: 'REVOKED' });

    await expect(owner.findLive()).resolves.toBeNull();
    await expect(owner.find(created.id)).resolves.toMatchObject({ status: 'REVOKED' });
    await expect(owner.findCurrent()).resolves.toMatchObject({ id: created.id, status: 'REVOKED' });
    await expect(stranger.findCurrent()).resolves.toBeNull();
  });

  it('prefers the live connection over a revoked one', async () => {
    await owner.create({ ...sealed, status: 'REVOKED' });
    const live = await owner.create(sealed);

    await expect(owner.findCurrent()).resolves.toMatchObject({ id: live.id, status: 'ACTIVE' });
  });

  it('updates and deletes a connection only for its owner', async () => {
    const created = await owner.create(sealed);

    await expect(stranger.update(created.id, { status: 'REVOKED' })).resolves.toBeNull();
    await expect(
      owner.update(created.id, { status: 'NEEDS_ATTENTION', lastErrors: 'bank down' })
    ).resolves.toMatchObject({
      status: 'NEEDS_ATTENTION',
      lastErrors: 'bank down',
    });
    await expect(stranger.delete(created.id)).resolves.toBe(0);
    await expect(owner.delete(created.id)).resolves.toBe(1);
    await expect(BankConnection.count()).resolves.toBe(0);
  });
});
