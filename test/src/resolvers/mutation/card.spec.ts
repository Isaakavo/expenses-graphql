import { CardCreditSettings, CurrencyCode, GoalKind } from '../../../../src/generated/graphql.js';
import { Card } from '../../../../src/models/card.js';
import { Category, Expense, Goal, SubCategory } from '../../../../src/models/index.js';
import { Period } from '../../../../src/models/periods.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const CREATE =
  'mutation Create($input: CreateCardInput) { createCard(input: $input) { id bank alias isDebit isDigital currency } }';
const UPDATE =
  'mutation Update($input: UpdateCardInput) { updateCard(input: $input) { id bank alias isDebit currency } }';
const DELETE = 'mutation Delete($id: ID!) { deleteCard(id: $id) }';

const invalid = (argumentName: string) => ({
  extensions: { code: 'VALIDATION_ERROR', argumentName },
});
const notFound = { extensions: { code: 'NOT_FOUND' } };

useSqliteModels();

const seed = (overrides: Partial<Pick<Card, 'userId' | 'isDebit'>> = {}) =>
  Card.create({ userId, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, ...overrides });

describe('createCard mutation', () => {
  it('creates a trimmed card with its currency for the user', async () => {
    const result = await execute(CREATE, {
      input: { bank: ' BBVA ', alias: ' Main ', isDebit: true, isDigital: false, currency: 'USD' },
    });

    expect(result.data?.createCard).toMatchObject({
      bank: 'BBVA',
      alias: 'Main',
      isDebit: true,
      isDigital: false,
      currency: 'USD',
    });
    await expect(Card.findOne()).resolves.toMatchObject({ userId });
  });

  it('stores a blank alias as null', async () => {
    const result = await execute(CREATE, { input: { bank: 'Nu', alias: '  ' } });

    expect(result.data?.createCard).toMatchObject({ alias: null, currency: null });
  });

  it.each([
    ['bank', { bank: ' ' }],
    ['bank', { bank: 'a'.repeat(51) }],
    ['alias', { bank: 'BBVA', alias: 'a'.repeat(51) }],
  ])('rejects an invalid %s without creating anything', async (argumentName, input) => {
    const result = await execute(CREATE, { input });

    expect(result.errors?.[0]).toMatchObject(invalid(argumentName));
    await expect(Card.count()).resolves.toBe(0);
  });
});

describe('updateCard mutation', () => {
  it('changes only the sent fields', async () => {
    const card = await seed();

    const result = await execute(UPDATE, { input: { id: card.id, bank: 'Nu', currency: 'USD' } });

    expect(result.data?.updateCard).toEqual({
      id: card.id,
      bank: 'Nu',
      alias: 'Main',
      isDebit: true,
      currency: 'USD',
    });
  });

  it('keeps the stored currency when it is omitted or null', async () => {
    const card = await seed();
    await execute(UPDATE, { input: { id: card.id, bank: 'BBVA', currency: 'MXN' } });

    await execute(UPDATE, { input: { id: card.id, bank: 'BBVA' } });
    const result = await execute(UPDATE, { input: { id: card.id, bank: 'BBVA', currency: null } });

    expect(result.data?.updateCard).toMatchObject({ currency: 'MXN' });
  });

  it('clears the alias with an empty string and changes the type', async () => {
    const card = await seed();

    const result = await execute(UPDATE, {
      input: { id: card.id, bank: 'BBVA', alias: '', isDebit: false, isDigital: true },
    });

    expect(result.data?.updateCard).toMatchObject({ alias: null, isDebit: false });
  });

  it('does not touch the card of another user', async () => {
    const card = await seed({ userId: 'someone-else' });

    const result = await execute(UPDATE, { input: { id: card.id, bank: 'Nu' } });

    expect(result.errors?.[0]).toMatchObject(notFound);
    await expect(Card.findByPk(card.id)).resolves.toMatchObject({ bank: 'BBVA' });
  });
});

describe('deleteCard mutation', () => {
  it('deletes the card of the user', async () => {
    const card = await seed();

    const result = await execute(DELETE, { id: card.id });

    expect(result.data).toEqual({ deleteCard: true });
    await expect(Card.count()).resolves.toBe(0);
  });

  it('does not delete the card of another user', async () => {
    const card = await seed({ userId: 'someone-else' });

    const result = await execute(DELETE, { id: card.id });

    expect(result.errors?.[0]).toMatchObject(notFound);
    await expect(Card.count()).resolves.toBe(1);
  });
});

const ARCHIVE = 'mutation Archive($id: ID!) { archiveCard(id: $id) { archived } }';
const UNARCHIVE = 'mutation Unarchive($id: ID!) { unarchiveCard(id: $id) { archived } }';

const seedExpense = async (cardId: string) => {
  const category = await Category.create({ name: 'Food' });
  const subCategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
  const period = await Period.create({
    userId,
    type: 'FORTNIGHTLY',
    startDate: new Date('2026-12-01T00:00:00Z'),
    endDate: new Date('2026-12-14T00:00:00Z'),
  });
  await Expense.create({
    userId,
    periodId: period.id,
    cardId,
    concept: 'Lunch',
    total: 10,
    currency: CurrencyCode.MXN,
    payBefore: new Date('2026-12-01T00:00:00Z'),
    subCategoryId: subCategory.id,
  });
};

describe('card archive', () => {
  it('archives and restores a card without losing its expenses', async () => {
    const card = await seed();
    await seedExpense(card.id);

    const archived = await execute(ARCHIVE, { id: card.id });
    const hidden = await execute('{ cardList { id } }');
    const all = await execute('{ cardList(includeArchived: true) { id } }');
    const restored = await execute(UNARCHIVE, { id: card.id });

    expect(archived.data).toEqual({ archiveCard: { archived: true } });
    expect(hidden.data).toEqual({ cardList: [] });
    expect(all.data).toEqual({ cardList: [{ id: card.id }] });
    expect(restored.data).toEqual({ unarchiveCard: { archived: false } });
    await expect(Expense.count({ where: { cardId: card.id } })).resolves.toBe(1);
  });

  it('removes the card as the default of its events', async () => {
    const card = await seed();
    const goal = await Goal.create({
      userId,
      name: 'Trip',
      kind: GoalKind.REIMBURSABLE,
      currency: CurrencyCode.MXN,
      defaultCardId: card.id,
      startDate: '2026-12-01',
    });

    await execute(ARCHIVE, { id: card.id });

    await expect(goal.reload()).resolves.toMatchObject({ defaultCardId: null });
  });

  it('reports an archived card on its expenses', async () => {
    const card = await seed();
    await seedExpense(card.id);
    await execute(ARCHIVE, { id: card.id });

    const result = await execute('{ allExpenses { card { archived } } }');

    expect(result.data).toEqual({ allExpenses: [{ card: { archived: true } }] });
  });

  it('keeps the first archive date', async () => {
    const card = await seed();
    await execute(ARCHIVE, { id: card.id });
    const { archivedAt } = await card.reload();

    await execute(ARCHIVE, { id: card.id });

    await expect(card.reload()).resolves.toMatchObject({ archivedAt });
  });

  it('does not archive the card of another user', async () => {
    const card = await seed({ userId: 'someone-else' });

    const result = await execute(ARCHIVE, { id: card.id });

    expect(result.errors?.[0]).toMatchObject(notFound);
  });

  it('refuses to delete a card with expenses', async () => {
    const card = await seed();
    await seedExpense(card.id);

    const result = await execute(DELETE, { id: card.id });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'CARD_HAS_EXPENSES' } });
    await expect(Card.count()).resolves.toBe(1);
  });
});

const SET_CREDIT =
  'mutation Set($cardId: ID!, $input: CardCreditSettingsInput) { setCardCreditSettings(cardId: $cardId, input: $input) { id creditSettings { paymentMode statementDay paymentDueDay creditLimit openingBalance balanceSince } } }';

const seedCredit = () => seed({ isDebit: false });
const setCredit = (variables: Record<string, unknown>) =>
  execute<{ setCardCreditSettings: { creditSettings: CardCreditSettings | null } }>(SET_CREDIT, variables);

describe('setCardCreditSettings mutation', () => {
  it('tracks a credit card paid every quincena', async () => {
    const card = await seedCredit();

    const result = await setCredit({
      cardId: card.id,
      input: { paymentMode: 'FORTNIGHTLY', balanceSince: '2026-12-16' },
    });

    expect(result.data?.setCardCreditSettings.creditSettings).toEqual({
      paymentMode: 'FORTNIGHTLY',
      statementDay: null,
      paymentDueDay: null,
      creditLimit: null,
      openingBalance: '$0.00',
      balanceSince: '2026-12-16',
    });
  });

  it('tracks a card paid by statement with its limit and prior debt', async () => {
    const card = await seedCredit();

    const result = await setCredit({
      cardId: card.id,
      input: {
        paymentMode: 'STATEMENT',
        statementDay: 28,
        paymentDueDay: 18,
        creditLimit: 50000,
        openingBalance: 1234.5,
        balanceSince: '2026-12-01',
      },
    });

    expect(result.data?.setCardCreditSettings.creditSettings).toEqual({
      paymentMode: 'STATEMENT',
      statementDay: 28,
      paymentDueDay: 18,
      creditLimit: '$50,000.00',
      openingBalance: '$1,234.50',
      balanceSince: '2026-12-01',
    });
  });

  it('keeps optional cut-off and due days in the fortnightly mode', async () => {
    const card = await seedCredit();

    const result = await setCredit({
      cardId: card.id,
      input: { paymentMode: 'FORTNIGHTLY', statementDay: 12, paymentDueDay: 2, balanceSince: '2026-12-16' },
    });

    expect(result.data?.setCardCreditSettings.creditSettings).toMatchObject({ statementDay: 12, paymentDueDay: 2 });
    await expect(card.reload()).resolves.toMatchObject({ statementDay: 12, paymentDueDay: 2 });
  });

  it('stops tracking with a null input', async () => {
    const card = await seedCredit();
    await setCredit({ cardId: card.id, input: { paymentMode: 'FORTNIGHTLY', balanceSince: '2026-12-16' } });

    const result = await setCredit({ cardId: card.id, input: null });

    expect(result.data?.setCardCreditSettings.creditSettings).toBeNull();
    await expect(card.reload()).resolves.toMatchObject({ paymentMode: null, balanceSince: null, openingBalance: null });
  });

  it.each([
    ['statementDay', { paymentMode: 'STATEMENT', paymentDueDay: 5 }],
    ['statementDay', { paymentMode: 'STATEMENT', statementDay: 32, paymentDueDay: 5 }],
    ['paymentDueDay', { paymentMode: 'STATEMENT', statementDay: 10, paymentDueDay: 0 }],
    ['paymentDueDay', { paymentMode: 'FORTNIGHTLY', statementDay: 10 }],
    ['statementDay', { paymentMode: 'FORTNIGHTLY', paymentDueDay: 10 }],
    ['creditLimit', { paymentMode: 'FORTNIGHTLY', creditLimit: 0 }],
    ['creditLimit', { paymentMode: 'FORTNIGHTLY', creditLimit: 0.004 }],
    ['openingBalance', { paymentMode: 'FORTNIGHTLY', openingBalance: -1 }],
    ['balanceSince', { paymentMode: 'FORTNIGHTLY', balanceSince: '2026-02-30' }],
  ])('rejects an invalid %s', async (argumentName, input) => {
    const card = await seedCredit();

    const result = await setCredit({ cardId: card.id, input: { balanceSince: '2026-12-16', ...input } });

    expect(result.errors?.[0]).toMatchObject(invalid(argumentName));
    await expect(card.reload()).resolves.toMatchObject({ paymentMode: null });
  });

  it('refuses a debit card', async () => {
    const card = await seed();

    const result = await setCredit({
      cardId: card.id,
      input: { paymentMode: 'FORTNIGHTLY', balanceSince: '2026-12-16' },
    });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'CARD_NOT_CREDIT' } });
  });

  it('does not touch the card of another user', async () => {
    const card = await seed({ userId: 'someone-else' });

    const result = await setCredit({
      cardId: card.id,
      input: { paymentMode: 'FORTNIGHTLY', balanceSince: '2026-12-16' },
    });

    expect(result.errors?.[0]).toMatchObject(notFound);
  });

  it('clears the settings when the card becomes a debit card', async () => {
    const card = await seedCredit();
    await setCredit({ cardId: card.id, input: { paymentMode: 'FORTNIGHTLY', balanceSince: '2026-12-16' } });

    await execute(UPDATE, { input: { id: card.id, bank: 'BBVA', isDebit: true } });

    await expect(card.reload()).resolves.toMatchObject({ isDebit: true, paymentMode: null, balanceSince: null });
  });
});
