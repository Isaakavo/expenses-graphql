import {
  BankAccess,
  BankAccountSet,
  BankConnectRequest,
  BankDateWindow,
  BankFetchQuery,
  BankProviderId,
  CivilDate,
} from './types.js';

export interface BankProvider {
  readonly id: BankProviderId;
  connect(request: BankConnectRequest): Promise<BankAccess>;
  fetchAccounts(access: BankAccess, query: BankFetchQuery): Promise<BankAccountSet>;
  planWindows(startOn: CivilDate, endOnExclusive: CivilDate): BankDateWindow[];
}
