import { createSimplefinProvider } from '../simplefin/simplefin-provider.js';
import { BankProvider } from './bank-provider.js';
import { BankProviderFailure } from './errors.js';

const registry: Record<string, () => BankProvider> = {
  simplefin: () => createSimplefinProvider(),
};

export const configuredBankProviderId = (): string => {
  const configured = process.env.BANK_PROVIDER?.trim() ?? '';
  return configured === '' ? 'simplefin' : configured;
};

export const getBankProvider = (
  id: string = configuredBankProviderId()
): BankProvider => {
  if (!Object.prototype.hasOwnProperty.call(registry, id)) {
    throw new BankProviderFailure('UNKNOWN_PROVIDER', 'Unknown bank provider');
  }
  return registry[id]();
};
