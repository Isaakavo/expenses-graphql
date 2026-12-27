import { GraphQLError } from 'graphql';
import { CurrencyCode } from '../../../src/generated/graphql.js';
import { SavingsFund } from '../../../src/models/index.js';
import {
  SavingsFundRepository,
  savingsFundNotFound,
} from '../../../src/repository/savings-fund-repository.js';
import { postgresUrl, usePostgresModels } from './postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const { MXN, USD } = CurrencyCode;

const fundInput = (name: string, currency = MXN) => ({
  name,
  currency,
  openingBalance: '0',
  openingDate: '2026-01-01',
});

const notFound = { extensions: { code: 'SAVINGS_FUND_NOT_FOUND' } };

describe('savingsFundNotFound', () => {
  it('builds a SAVINGS_FUND_NOT_FOUND error', () => {
    const error = savingsFundNotFound();

    expect(error).toBeInstanceOf(GraphQLError);
    expect(error.message).toBe('Savings fund not found');
    expect(error.extensions).toEqual({ code: 'SAVINGS_FUND_NOT_FOUND' });
  });
});

describe.skipIf(!postgresUrl)('SavingsFundRepository on Postgres', () => {
  const db = usePostgresModels('savings_fund_repository_test');
  let repoA: SavingsFundRepository;
  let repoB: SavingsFundRepository;

  beforeEach(() => {
    repoA = new SavingsFundRepository(userA, db());
    repoB = new SavingsFundRepository(userB, db());
  });

  describe('getOrCreateDefaultFund', () => {
    it('promotes the oldest active fund when none is the default', async () => {
      const oldest = await SavingsFund.create({ userId: userA, name: 'Old', currency: USD, isDefault: false });
      await SavingsFund.create({ userId: userA, name: 'New', currency: MXN, isDefault: false });
      const currency = vi.fn(async () => MXN);

      const fund = await repoA.getOrCreateDefaultFund('Savings', currency);

      expect(fund).toMatchObject({ id: oldest.id, name: 'Old', isDefault: true });
      expect((await SavingsFund.findByPk(oldest.id)).isDefault).toBe(true);
      expect(currency).not.toHaveBeenCalled();
    });

    it('ignores the funds of other users and creates its own default', async () => {
      await SavingsFund.create({ userId: userB, name: 'Theirs', currency: USD, isDefault: true });

      const fund = await repoA.getOrCreateDefaultFund('Savings', async () => USD);

      expect(fund).toMatchObject({ name: 'Savings', currency: USD, isDefault: true });
      expect(await SavingsFund.count({ where: { userId: userA } })).toBe(1);
    });
  });

  describe('getFunds', () => {
    it('lists the funds of the user, default first, archived only when asked', async () => {
      const first = await repoA.createFund(fundInput('First'), false);
      const second = await repoA.createFund(fundInput('Second'), true);
      const archived = await repoA.createFund(fundInput('Archived'), false);
      await repoA.setArchived(archived.id, true);
      await repoB.createFund(fundInput('Theirs'), false);

      expect((await repoA.getFunds()).map((fund) => fund.id)).toEqual([second.id, first.id]);
      expect((await repoA.getFunds(true)).map((fund) => fund.id)).toEqual([
        second.id,
        first.id,
        archived.id,
      ]);
    });
  });

  describe('updateFund', () => {
    it('updates its own fund and returns it', async () => {
      const fund = await repoA.createFund(fundInput('Old name'), false);

      await expect(repoA.updateFund(fund.id, { name: 'New name' })).resolves.toMatchObject({
        id: fund.id,
        name: 'New name',
      });
    });

    it('throws SAVINGS_FUND_NOT_FOUND for the fund of another user', async () => {
      const fund = await repoA.createFund(fundInput('Mine'), false);

      await expect(repoB.updateFund(fund.id, { name: 'Stolen' })).rejects.toMatchObject(notFound);
      expect((await SavingsFund.findByPk(fund.id)).name).toBe('Mine');
    });
  });

  describe('makeDefault', () => {
    it('moves the default to its own active fund', async () => {
      const first = await repoA.createFund(fundInput('First'), false);
      const second = await repoA.createFund(fundInput('Second'), false);

      await expect(repoA.makeDefault(second.id)).resolves.toMatchObject({ id: second.id, isDefault: true });
      expect((await SavingsFund.findByPk(first.id)).isDefault).toBe(false);
    });

    it('rolls back and throws for the fund of another user', async () => {
      const mine = await repoA.createFund(fundInput('Mine'), false);
      const theirs = await repoB.createFund(fundInput('Theirs'), false);

      await expect(repoB.makeDefault(mine.id)).rejects.toMatchObject(notFound);
      expect((await SavingsFund.findByPk(theirs.id)).isDefault).toBe(true);
      expect((await SavingsFund.findByPk(mine.id)).isDefault).toBe(true);
    });

    it('throws for an archived fund', async () => {
      await repoA.createFund(fundInput('Default'), false);
      const archived = await repoA.createFund(fundInput('Archived'), false);
      await repoA.setArchived(archived.id, true);

      await expect(repoA.makeDefault(archived.id)).rejects.toMatchObject(notFound);
    });
  });

  describe('setArchived', () => {
    it('archives and restores its own non-default fund', async () => {
      await repoA.createFund(fundInput('Default'), false);
      const fund = await repoA.createFund(fundInput('Other'), false);

      await expect(repoA.setArchived(fund.id, true)).resolves.toMatchObject({ archived: true });
      await expect(repoA.setArchived(fund.id, false)).resolves.toMatchObject({ archived: false });
    });

    it('throws for the default fund and for the fund of another user', async () => {
      const defaultFund = await repoA.createFund(fundInput('Default'), false);
      const other = await repoA.createFund(fundInput('Other'), false);

      await expect(repoA.setArchived(defaultFund.id, true)).rejects.toMatchObject(notFound);
      await expect(repoB.setArchived(other.id, true)).rejects.toMatchObject(notFound);
      expect((await SavingsFund.findByPk(other.id)).archivedAt).toBeNull();
    });
  });

  describe('deleteFund', () => {
    it('deletes only its own non-default fund', async () => {
      const defaultFund = await repoA.createFund(fundInput('Default'), false);
      const other = await repoA.createFund(fundInput('Other'), false);

      await expect(repoA.deleteFund(defaultFund.id)).rejects.toMatchObject(notFound);
      await expect(repoB.deleteFund(other.id)).rejects.toMatchObject(notFound);
      await expect(repoA.deleteFund(other.id)).resolves.toBe(true);
      expect(await SavingsFund.findByPk(other.id)).toBeNull();
      expect(await SavingsFund.findByPk(defaultFund.id)).not.toBeNull();
    });
  });
});
