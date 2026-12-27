import { GraphQLError } from 'graphql';
import { SavingsService } from '../../../../src/service/savings-service.js';
import { logger } from '../../../../src/logger.js';
import { SavingsDirection } from '../../../../src/generated/graphql.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { fundDto, movementDto } from '../fixtures.js';

vi.mock('../../../../src/service/savings-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(SavingsService.prototype.todayIso).mockReturnValue('2026-02-15');
});

const expectServiceScopedToUser = () => expect(SavingsService).toHaveBeenCalledWith(userId, sequelizeClient);

describe('savings fund mutations', () => {
  it('createSavingsFund passes the input and returns the adapted fund', async () => {
    vi.mocked(SavingsService.prototype.createFund).mockResolvedValue(fundDto());
    const input = { name: 'Emergency', currency: 'MXN', openingBalance: 1500.5, openingDate: '2026-01-01', annualRate: 10.5 };

    const result = await execute(
      'mutation Create($input: CreateSavingsFundInput!) { createSavingsFund(input: $input) { id openingBalance annualRate } }',
      { input }
    );

    expectServiceScopedToUser();
    expect(SavingsService.prototype.createFund).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ createSavingsFund: { id: 'fund-1', openingBalance: '$1,500.50', annualRate: 10.5 } });
  });

  it('updateSavingsFund passes the input and returns the adapted fund', async () => {
    vi.mocked(SavingsService.prototype.updateFund).mockResolvedValue(fundDto({ name: 'Renamed' }));
    const input = { id: 'fund-1', name: 'Renamed' };

    const result = await execute(
      'mutation Update($input: UpdateSavingsFundInput!) { updateSavingsFund(input: $input) { id name } }',
      { input }
    );

    expectServiceScopedToUser();
    expect(SavingsService.prototype.updateFund).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ updateSavingsFund: { id: 'fund-1', name: 'Renamed' } });
  });

  it('archiveSavingsFund archives the fund by id', async () => {
    vi.mocked(SavingsService.prototype.archiveFund).mockResolvedValue(fundDto({ archived: true }));

    const result = await execute('mutation Archive($id: ID!) { archiveSavingsFund(id: $id) { id archived } }', { id: 'fund-1' });

    expectServiceScopedToUser();
    expect(SavingsService.prototype.archiveFund).toHaveBeenCalledWith('fund-1');
    expect(result.data).toEqual({ archiveSavingsFund: { id: 'fund-1', archived: true } });
  });

  it('unarchiveSavingsFund unarchives the fund by id', async () => {
    vi.mocked(SavingsService.prototype.unarchiveFund).mockResolvedValue(fundDto());

    const result = await execute('mutation Unarchive($id: ID!) { unarchiveSavingsFund(id: $id) { id archived } }', { id: 'fund-1' });

    expectServiceScopedToUser();
    expect(SavingsService.prototype.unarchiveFund).toHaveBeenCalledWith('fund-1');
    expect(result.data).toEqual({ unarchiveSavingsFund: { id: 'fund-1', archived: false } });
  });

  it('deleteSavingsFund returns the service result', async () => {
    vi.mocked(SavingsService.prototype.deleteFund).mockResolvedValue(true);

    const result = await execute('mutation Delete($id: ID!) { deleteSavingsFund(id: $id) }', { id: 'fund-1' });

    expectServiceScopedToUser();
    expect(SavingsService.prototype.deleteFund).toHaveBeenCalledWith('fund-1');
    expect(result.data).toEqual({ deleteSavingsFund: true });
  });

  it('deleteSavingsFund surfaces the service error code', async () => {
    vi.mocked(SavingsService.prototype.deleteFund).mockRejectedValue(
      new GraphQLError('Fund has movements', { extensions: { code: 'VALIDATION_ERROR', argumentName: 'id' } })
    );

    const result = await execute('mutation Delete($id: ID!) { deleteSavingsFund(id: $id) }', { id: 'fund-1' });

    expect(result.errors?.[0]).toMatchObject({
      path: ['deleteSavingsFund'],
      extensions: { code: 'VALIDATION_ERROR', argumentName: 'id' },
    });
    expect(logger.error).toHaveBeenCalledWith('[deleteSavingsFund] Fund has movements', expect.anything());
  });
});

describe('savings movement mutations', () => {
  it('addSavingsMovement adapts the movement against today', async () => {
    vi.mocked(SavingsService.prototype.addMovement).mockResolvedValue(movementDto({ date: '2026-02-20' }));
    const input = { fundId: 'fund-1', kind: 'DEPOSIT', amount: 123.45, date: '2026-02-20' };

    const result = await execute(
      'mutation Add($input: AddSavingsMovementInput!) { addSavingsMovement(input: $input) { id amount scheduled } }',
      { input }
    );

    expectServiceScopedToUser();
    expect(SavingsService.prototype.addMovement).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ addSavingsMovement: { id: 'mov-1', amount: '$123.45', scheduled: true } });
  });

  it('updateSavingsMovement adapts the movement against today', async () => {
    vi.mocked(SavingsService.prototype.updateMovement).mockResolvedValue(movementDto());
    const input = { id: 'mov-1', amount: 123.45, date: '2026-02-10', direction: 'IN' };

    const result = await execute(
      'mutation Update($input: UpdateSavingsMovementInput!) { updateSavingsMovement(input: $input) { id scheduled } }',
      { input }
    );

    expectServiceScopedToUser();
    expect(SavingsService.prototype.updateMovement).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ updateSavingsMovement: { id: 'mov-1', scheduled: false } });
  });

  it('deleteSavingsMovement returns the service result', async () => {
    vi.mocked(SavingsService.prototype.deleteMovement).mockResolvedValue(true);

    const result = await execute('mutation Delete($id: ID!) { deleteSavingsMovement(id: $id) }', { id: 'mov-1' });

    expectServiceScopedToUser();
    expect(SavingsService.prototype.deleteMovement).toHaveBeenCalledWith('mov-1');
    expect(result.data).toEqual({ deleteSavingsMovement: true });
  });

  it('transferSavings returns both legs of the transfer', async () => {
    vi.mocked(SavingsService.prototype.transfer).mockResolvedValue([
      movementDto({ id: 'out', direction: SavingsDirection.OUT, transferId: 't-1', counterpartFundId: 'fund-2' }),
      movementDto({ id: 'in', fundId: 'fund-2', transferId: 't-1', counterpartFundId: 'fund-1' }),
    ]);
    const input = { fromFundId: 'fund-1', toFundId: 'fund-2', amount: 123.45, date: '2026-02-10' };

    const result = await execute(
      'mutation Transfer($input: TransferSavingsInput!) { transferSavings(input: $input) { id fundId direction transferId counterpartFundId } }',
      { input }
    );

    expectServiceScopedToUser();
    expect(SavingsService.prototype.transfer).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({
      transferSavings: [
        { id: 'out', fundId: 'fund-1', direction: 'OUT', transferId: 't-1', counterpartFundId: 'fund-2' },
        { id: 'in', fundId: 'fund-2', direction: 'IN', transferId: 't-1', counterpartFundId: 'fund-1' },
      ],
    });
  });

  it('reconcileSavingsFund returns the adjustment movement', async () => {
    vi.mocked(SavingsService.prototype.reconcile).mockResolvedValue(movementDto({ id: 'adj' }));
    const input = { fundId: 'fund-1', actualBalance: 2000, kind: 'ADJUSTMENT' };

    const result = await execute(
      'mutation Reconcile($input: ReconcileSavingsFundInput!) { reconcileSavingsFund(input: $input) { id amount } }',
      { input }
    );

    expectServiceScopedToUser();
    expect(SavingsService.prototype.reconcile).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({ reconcileSavingsFund: { id: 'adj', amount: '$123.45' } });
  });

  it('reconcileSavingsFund returns null when the balance already matches', async () => {
    vi.mocked(SavingsService.prototype.reconcile).mockResolvedValue(null);

    const result = await execute(
      'mutation Reconcile($input: ReconcileSavingsFundInput!) { reconcileSavingsFund(input: $input) { id } }',
      { input: { fundId: 'fund-1', actualBalance: 2000, kind: 'ADJUSTMENT' } }
    );

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ reconcileSavingsFund: null });
  });
});
