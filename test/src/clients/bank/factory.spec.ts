import { BankProviderFailure } from '../../../../src/clients/bank/errors.js';
import {
  configuredBankProviderId,
  getBankProvider,
} from '../../../../src/clients/bank/factory.js';
import { getBankProvider as getBankProviderFromIndex } from '../../../../src/clients/bank/index.js';

describe('configuredBankProviderId', () => {
  const previous = process.env.BANK_PROVIDER;

  afterEach(() => {
    if (previous == null) {
      delete process.env.BANK_PROVIDER;
    } else {
      process.env.BANK_PROVIDER = previous;
    }
  });

  it('defaults to SimpleFIN when the variable is missing or blank', () => {
    delete process.env.BANK_PROVIDER;
    expect(configuredBankProviderId()).toBe('simplefin');
    process.env.BANK_PROVIDER = '  ';
    expect(configuredBankProviderId()).toBe('simplefin');
  });

  it('reads a configured provider id', () => {
    process.env.BANK_PROVIDER = ' simplefin ';
    expect(configuredBankProviderId()).toBe('simplefin');
  });
});

describe('getBankProvider', () => {
  const previous = process.env.BANK_PROVIDER;

  afterEach(() => {
    if (previous == null) {
      delete process.env.BANK_PROVIDER;
    } else {
      process.env.BANK_PROVIDER = previous;
    }
  });

  it('returns the SimpleFIN adapter by default', () => {
    delete process.env.BANK_PROVIDER;
    expect(getBankProvider().id).toBe('simplefin');
    expect(getBankProviderFromIndex().id).toBe('simplefin');
  });

  it('returns a registered provider by id', () => {
    expect(getBankProvider('simplefin').id).toBe('simplefin');
  });

  it('rejects an unknown provider', () => {
    expect(() => getBankProvider('plaid')).toThrow(BankProviderFailure);
    expect(() => getBankProvider('plaid')).toThrow('Unknown bank provider');
    process.env.BANK_PROVIDER = 'plaid';
    expect(() => getBankProvider()).toThrow('Unknown bank provider');
    expect(() => getBankProvider('constructor')).toThrow('Unknown bank provider');
  });
});
