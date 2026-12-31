export type CivilDate = string;

export type SignedCents = bigint;

export type BankProviderId = 'simplefin';

export type BankErrorScope = 'general' | 'connection' | 'account';

export type BankAccountError = {
  scope: BankErrorScope;
  code: string;
  message: string;
  connectionId: string | null;
  accountId: string | null;
};

export type BankTransaction = {
  id: string;
  amountCents: SignedCents;
  description: string;
  civilDate: CivilDate | null;
  pending: boolean;
};

export type BankAccount = {
  id: string;
  connectionId: string;
  name: string;
  currency: string;
  balanceCents: SignedCents;
  balanceOn: CivilDate;
  transactions: BankTransaction[];
};

export type BankAccountSet = {
  errors: BankAccountError[];
  accounts: BankAccount[];
  historyFrom?: CivilDate | null;
};

export type BankAccess = {
  credential: string;
};

export type BankConnectRequest = {
  provider: 'simplefin';
  setupToken: string;
};

export type BankFetchQuery =
  | { mode: 'balances' }
  | { mode: 'transactions'; startOn: CivilDate; endOnExclusive: CivilDate };

export type BankDateWindow = {
  startOn: CivilDate;
  endOnExclusive: CivilDate;
};
