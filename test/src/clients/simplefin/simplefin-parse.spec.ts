import {
  amountToCents,
  parseAccountSet,
  sanitizeSimplefinMessage,
} from '../../../../src/clients/simplefin/simplefin-parse.js';

describe('sanitizeSimplefinMessage', () => {
  it('removes URLs and credentials and caps the length', () => {
    expect(
      sanitizeSimplefinMessage(
        'See https://bridge.simplefin.org/x and https://user:secret@bridge.simplefin.org/simplefin now'
      )
    ).toBe('See and now');
    expect(sanitizeSimplefinMessage(`  ${'a'.repeat(220)}  `)).toHaveLength(200);
    expect(sanitizeSimplefinMessage(`con.auth ${'x'.repeat(220)}`)).toHaveLength(200);
    expect(sanitizeSimplefinMessage('user:secret@bridge.simplefin.org failed')).toBe('failed');
    expect(sanitizeSimplefinMessage('user:ab/cd@host token@host')).toBe('');
    expect(
      sanitizeSimplefinMessage('see bridge.simplefin.org/simplefin/claim/SECRET please')
    ).toBe('see please');
  });
});

describe('amountToCents', () => {
  it('parses signed decimal strings into cents', () => {
    expect(amountToCents('-12.30')).toBe(-1230n);
    expect(amountToCents('-12.3')).toBe(-1230n);
    expect(amountToCents('4')).toBe(400n);
    expect(amountToCents('+1.05')).toBe(105n);
    expect(amountToCents('1.005')).toBe(101n);
    expect(amountToCents('-1.005')).toBe(-101n);
    expect(amountToCents('1000000000.99')).toBe(100000000099n);
  });

  it('rejects strings that are not decimals', () => {
    expect(() => amountToCents('--5')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('-')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('1.2.3')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('0x1A')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('1,000')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('1e3')).toThrow('SimpleFIN amount is not a decimal');
    expect(() => amountToCents('$5')).toThrow('SimpleFIN amount is not a decimal');
  });
});

describe('parseAccountSet', () => {
  it('reads accounts, pending dates and sanitized errors', () => {
    const posted = Date.parse('2026-12-30T20:00:00Z') / 1000;
    const parsed = parseAccountSet({
      errlist: [
        {
          code: 'con.auth https://bridge.simplefin.org/help',
          msg: 'Login required https://bridge.simplefin.org/help',
          conn_id: 'CON-1',
          account_id: 'acc-1',
        },
        { code: 'act.failed' },
        'ignored',
      ],
      accounts: [
        {
          id: 'acc-1',
          name: 'Checking',
          conn_id: 'CON-1',
          currency: 'USD',
          balance: '10.00',
          'balance-date': posted,
          transactions: [
            {
              id: 'tx-1',
              posted: 0,
              amount: '-3.50',
              description: 'Cafe',
              pending: true,
              transacted_at: posted,
            },
            {
              id: 'tx-2',
              posted,
              amount: '1.00',
              description: 'Payroll',
            },
            { id: 'bad' },
            {
              id: 'tx-bad-amount',
              posted,
              amount: '--5',
              description: 'Bad',
            },
            'ignored',
          ],
        },
        {
          id: 'acc-2',
          name: 'Card',
          conn_id: 'CON-1',
          currency: 'USD',
          balance: '0.00',
          'balance-date': posted,
        },
        {
          id: 'acc-bad',
          name: 'Broken',
          conn_id: 'CON-1',
          currency: 'USD',
          balance: '$5',
          'balance-date': posted,
        },
        { id: 'skip' },
        'ignored',
      ],
    });

    expect(parsed.errors).toEqual([
      {
        code: 'con.auth',
        message: 'Login required',
        connectionId: 'CON-1',
        accountId: 'acc-1',
      },
    ]);
    expect(parsed.accounts).toHaveLength(2);
    expect(parsed.accounts[0].transactions).toEqual([
      {
        id: 'tx-1',
        amountCents: -350n,
        description: 'Cafe',
        posted: 0,
        transactedAt: posted,
        pending: true,
        civilDate: '2026-12-30',
      },
      {
        id: 'tx-2',
        amountCents: 100n,
        description: 'Payroll',
        posted,
        transactedAt: null,
        pending: false,
        civilDate: '2026-12-30',
      },
    ]);
    expect(parsed.accounts[1].transactions).toEqual([]);
  });

  it('treats missing lists as empty and rejects a non-object', () => {
    expect(parseAccountSet({})).toEqual({ errors: [], accounts: [] });
    expect(() => parseAccountSet(null)).toThrow('SimpleFIN account set is not an object');
    expect(() => parseAccountSet([])).toThrow('SimpleFIN account set is not an object');
  });

  it('rejects a present accounts or errlist that is not an array', () => {
    expect(() => parseAccountSet({ accounts: {} })).toThrow('SimpleFIN accounts is not an array');
    expect(() => parseAccountSet({ errlist: 'nope' })).toThrow('SimpleFIN errlist is not an array');
  });
});
