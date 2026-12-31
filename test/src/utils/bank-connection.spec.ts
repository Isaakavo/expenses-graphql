import { LIVE_BANK_CONNECTION_STATUSES } from '../../../src/utils/bank-connection.js';

describe('LIVE_BANK_CONNECTION_STATUSES', () => {
  it('lists the statuses that count as a live connection', () => {
    expect([...LIVE_BANK_CONNECTION_STATUSES]).toEqual(['ACTIVE', 'NEEDS_ATTENTION', 'PAYMENT_REQUIRED']);
  });
});
