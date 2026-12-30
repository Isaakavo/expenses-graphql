export type BankAccountKind = 'debit' | 'credit' | 'savings' | 'unknown';

const fold = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

export const bankAccountKind = (name: string): BankAccountKind => {
  const folded = fold(name);
  if (/\b(savings?|ahorro|way2save)\b/.test(folded)) {
    return 'savings';
  }
  if (/\b(checking|chequing|debit|debito)\b/.test(folded)) {
    return 'debit';
  }
  if (
    /\b(credit|visa|mastercard|amex|rewards|card)\b/.test(folded) ||
    /\b(freedom unlimited|sapphire preferred|active cash)\b/.test(folded)
  ) {
    return 'credit';
  }
  return 'unknown';
};

export const isSupportedBankCurrency = (currency: string): currency is 'USD' =>
  currency.trim() === 'USD';
