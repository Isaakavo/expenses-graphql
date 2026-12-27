import { CurrencyCode, SavingsDirection, SavingsMovementKind } from '../../../src/generated/graphql.js';
import { Goal, SavingsFund, SavingsMovement } from '../../../src/models/index.js';
import { SavingsLedgerRepository } from '../../../src/repository/savings-ledger-repository.js';
import { postgresUrl, usePostgresModels } from './postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';

describe.skipIf(!postgresUrl)('SavingsLedgerRepository on Postgres', () => {
  const db = usePostgresModels('savings_ledger_repository_test');
  let repoA: SavingsLedgerRepository;
  let repoB: SavingsLedgerRepository;
  let fundId: string;

  beforeEach(async () => {
    fundId = (await SavingsFund.create({ userId: userA, name: 'Savings', currency: CurrencyCode.MXN })).id;
    repoA = new SavingsLedgerRepository(userA, db());
    repoB = new SavingsLedgerRepository(userB, db());
  });

  const goal = (userId: string, name: string, fund: string | null) =>
    Goal.create({ userId, name, currency: CurrencyCode.MXN, startDate: '2026-01-01', fundId: fund });

  describe('getGoalFunds', () => {
    it('maps each goal of the user to its fund or null', async () => {
      const linked = await goal(userA, 'Linked', fundId);
      const loose = await goal(userA, 'Loose', null);
      const foreign = await goal(userB, 'Foreign', null);

      const funds = await repoA.getGoalFunds([linked.id, loose.id, foreign.id]);

      expect([...funds.entries()]).toEqual(
        expect.arrayContaining([
          [linked.id, fundId],
          [loose.id, null],
        ])
      );
      expect(funds.size).toBe(2);
    });

    it('returns an empty map without querying for no goals', async () => {
      const findAll = vi.spyOn(Goal, 'findAll');

      await expect(repoA.getGoalFunds([])).resolves.toEqual(new Map());
      expect(findAll).not.toHaveBeenCalled();
      findAll.mockRestore();
    });
  });

  describe('updateMovement', () => {
    const movement = () =>
      SavingsMovement.create({
        userId: userA,
        fundId,
        kind: SavingsMovementKind.DEPOSIT,
        direction: SavingsDirection.IN,
        amount: 100,
        occurredOn: '2026-10-01',
        auto: false,
      });

    it('updates its own movement and returns it', async () => {
      const row = await movement();

      const updated = await repoA.updateMovement(row.id, {
        amount: '250.00',
        occurredOn: '2026-10-02',
        comment: 'corrected',
      });

      expect(updated).toMatchObject({ id: row.id, amount: '250.00', occurredOn: '2026-10-02', comment: 'corrected' });
    });

    it('throws SAVINGS_MOVEMENT_NOT_FOUND for the movement of another user or a dismissed one', async () => {
      const row = await movement();
      const dismissed = await movement();
      await dismissed.update({ dismissedAt: new Date() });
      const input = { amount: '1.00', occurredOn: '2026-10-02', comment: null };

      await expect(repoB.updateMovement(row.id, input)).rejects.toMatchObject({
        extensions: { code: 'SAVINGS_MOVEMENT_NOT_FOUND' },
      });
      await expect(repoA.updateMovement(dismissed.id, input)).rejects.toMatchObject({
        extensions: { code: 'SAVINGS_MOVEMENT_NOT_FOUND' },
      });
      expect((await SavingsMovement.findByPk(row.id)).amount).toBe('100.00');
    });
  });
});
