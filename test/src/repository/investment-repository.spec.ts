import { InvestmentFeeRecord } from '../../../src/models/investment-fee-record.js';
import { InvestmentRecord } from '../../../src/models/investment-record.js';
import { InvestmentRepository } from '../../../src/repository/investment-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';

const purchase = (purchasedOn: string, amount = 1000) => ({
  amount,
  udiValue: 8.5,
  udiAmount: amount / 8.5,
  purchasedOn: new Date(purchasedOn),
});

describe('InvestmentRepository', () => {
  const db = useSqliteModels();
  const repoFor = (userId: string) => new InvestmentRepository(userId, db());

  it('creates a record for its user with the fixed commission and returns its DTO', async () => {
    const created = await repoFor(userA).createInvestmentRecord(purchase('2026-10-05T00:00:00Z'));

    expect(created).toEqual({
      id: expect.any(Number),
      userId: userA,
      amount: 1000,
      udiAmount: 1000 / 8.5,
      udiValue: 8.5,
      purchasedOn: new Date('2026-10-05T00:00:00Z'),
    });
    const stored = await InvestmentRecord.findByPk(created.id);
    expect(stored.udi_commission).toBe(1);
  });

  it('lists only the records of the user, newest purchase first', async () => {
    await repoFor(userA).createInvestmentRecord(purchase('2026-09-01T00:00:00Z', 100));
    await repoFor(userA).createInvestmentRecord(purchase('2026-10-01T00:00:00Z', 200));
    await repoFor(userB).createInvestmentRecord(purchase('2026-11-01T00:00:00Z', 300));

    const records = await repoFor(userA).getAllInvestmentRecords();

    expect(records.map((record) => record.amount)).toEqual([200, 100]);
    expect(records.every((record) => record.userId === userA)).toBe(true);
  });

  it('gets the fee record of the user', async () => {
    const fee = await InvestmentFeeRecord.create({
      userId: userA,
      monthlyBonus: 2.5,
      udiCommission: 1.2,
      yearlyBonus: 30,
      monthlyTotalBonus: 3.7,
      dateAdded: new Date('2026-01-01T00:00:00Z'),
    });

    await expect(repoFor(userA).getInvestmentFee(fee.id)).resolves.toEqual({
      id: fee.id,
      userId: userA,
      monthlyBonus: 2.5,
      udiCommission: 1.2,
      yearlyBonus: 30,
      monthlyTotalBonus: 3.7,
      dateAdded: new Date('2026-01-01T00:00:00Z'),
    });
    await expect(repoFor(userB).getInvestmentFee(fee.id)).rejects.toThrow(TypeError);
  });
});
