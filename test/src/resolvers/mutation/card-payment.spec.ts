import { CardPaymentMode } from '../../../../src/generated/graphql.js';
import { Card } from '../../../../src/models/card.js';
import { CardPayment } from '../../../../src/models/card-payment.js';
import { Period } from '../../../../src/models/periods.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const RECORD =
  'mutation Record($input: RecordCardPaymentInput!) { recordCardPayment(input: $input) { id cardId amount paidOn comment } }';
const UPDATE =
  'mutation Update($input: UpdateCardPaymentInput!) { updateCardPayment(input: $input) { amount paidOn comment } }';
const DELETE = 'mutation Delete($id: ID!) { deleteCardPayment(id: $id) }';
const LIST = 'query List($cardId: ID!) { cardPayments(cardId: $cardId) { amount paidOn } }';

type RecordResult = { recordCardPayment: { id: string } };

useSqliteModels();

const trackedCard = (overrides: Partial<Pick<Card, 'userId' | 'paymentMode' | 'balanceSince'>> = {}) =>
  Card.create({
    userId,
    bank: 'BBVA',
    isDebit: false,
    paymentMode: CardPaymentMode.FORTNIGHTLY,
    openingBalance: '0.00',
    balanceSince: '2026-12-01',
    ...overrides,
  });

const record = (input: Record<string, unknown>) => execute<RecordResult>(RECORD, { input });

describe('recordCardPayment mutation', () => {
  it('records a payment in the card currency', async () => {
    const card = await trackedCard();

    const result = await record({ cardId: card.id, amount: 1234.5, paidOn: '2026-12-15', comment: ' App BBVA ' });

    expect(result.data?.recordCardPayment).toMatchObject({
      cardId: card.id,
      amount: '$1,234.50',
      paidOn: '2026-12-15',
      comment: 'App BBVA',
    });
    await expect(CardPayment.findOne()).resolves.toMatchObject({ userId });
  });

  it.each([
    ['amount', { amount: 0, paidOn: '2026-12-15' }],
    ['amount', { amount: -5, paidOn: '2026-12-15' }],
    ['amount', { amount: 0.004, paidOn: '2026-12-15' }],
    ['paidOn', { amount: 5, paidOn: '15/12/2026' }],
    ['comment', { amount: 5, paidOn: '2026-12-15', comment: 'a'.repeat(256) }],
  ])('rejects an invalid %s', async (argumentName, input) => {
    const card = await trackedCard();

    const result = await record({ cardId: card.id, ...input });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName } });
    await expect(CardPayment.count()).resolves.toBe(0);
  });

  it('links the payment to the period it pays', async () => {
    const card = await trackedCard();
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });

    await record({ cardId: card.id, amount: 5, paidOn: '2026-12-29', periodId: period.id });

    await expect(CardPayment.findOne()).resolves.toMatchObject({ periodId: period.id, paidOn: '2026-12-29' });
  });

  it('rejects a period of nobody', async () => {
    const card = await trackedCard();

    const result = await record({ cardId: card.id, amount: 5, paidOn: '2026-12-15', periodId: '99999999-9999-4999-8999-999999999999' });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'periodId' } });
  });

  it('refuses a card without credit settings', async () => {
    const card = await trackedCard({ paymentMode: null, balanceSince: null });

    const result = await record({ cardId: card.id, amount: 5, paidOn: '2026-12-15' });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'CARD_NOT_TRACKED' } });
  });

  it('refuses the card of another user', async () => {
    const card = await trackedCard({ userId: 'someone-else' });

    const result = await record({ cardId: card.id, amount: 5, paidOn: '2026-12-15' });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'NOT_FOUND' } });
  });
});

describe('cardPayments query', () => {
  it('lists the payments of the card, newest first', async () => {
    const card = await trackedCard();
    await record({ cardId: card.id, amount: 100, paidOn: '2026-12-01' });
    await record({ cardId: card.id, amount: 200, paidOn: '2026-12-15' });

    const result = await execute(LIST, { cardId: card.id });

    expect(result.data?.cardPayments).toEqual([
      { amount: '$200.00', paidOn: '2026-12-15' },
      { amount: '$100.00', paidOn: '2026-12-01' },
    ]);
  });

  it('does not list the payments of another user', async () => {
    const card = await trackedCard({ userId: 'someone-else' });

    const result = await execute(LIST, { cardId: card.id });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'NOT_FOUND' } });
  });
});

describe('updateCardPayment mutation', () => {
  it('changes the amount and date and removes an omitted comment', async () => {
    const card = await trackedCard();
    const created = await record({ cardId: card.id, amount: 100, paidOn: '2026-12-01', comment: 'App' });
    const id = created.data?.recordCardPayment.id;

    const result = await execute(UPDATE, { input: { id, amount: 250, paidOn: '2026-12-15' } });

    expect(result.data?.updateCardPayment).toEqual({ amount: '$250.00', paidOn: '2026-12-15', comment: null });
  });

  it('rejects an invalid amount and keeps the payment', async () => {
    const card = await trackedCard();
    const created = await record({ cardId: card.id, amount: 100, paidOn: '2026-12-01' });
    const id = created.data?.recordCardPayment.id;

    const result = await execute(UPDATE, { input: { id, amount: 0, paidOn: '2026-12-15' } });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'amount' } });
    await expect(CardPayment.findOne()).resolves.toMatchObject({ paidOn: '2026-12-01' });
  });

  it('does not update the payment of another user', async () => {
    const card = await trackedCard({ userId: 'someone-else' });
    const payment = await CardPayment.create({
      userId: 'someone-else',
      cardId: card.id,
      amount: '10.00',
      paidOn: '2026-12-01',
    });

    const result = await execute(UPDATE, { input: { id: payment.id, amount: 5, paidOn: '2026-12-02' } });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'CARD_PAYMENT_NOT_FOUND' } });
  });
});

describe('deleteCardPayment mutation', () => {
  it('deletes a payment of the user', async () => {
    const card = await trackedCard();
    const created = await record({ cardId: card.id, amount: 100, paidOn: '2026-12-01' });

    const result = await execute(DELETE, { id: created.data?.recordCardPayment.id });

    expect(result.data?.deleteCardPayment).toBe(true);
    await expect(CardPayment.count()).resolves.toBe(0);
  });

  it('does not delete the payment of another user', async () => {
    const card = await trackedCard({ userId: 'someone-else' });
    const payment = await CardPayment.create({
      userId: 'someone-else',
      cardId: card.id,
      amount: '10.00',
      paidOn: '2026-12-01',
    });

    const result = await execute(DELETE, { id: payment.id });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'CARD_PAYMENT_NOT_FOUND' } });
    await expect(CardPayment.count()).resolves.toBe(1);
  });
});
