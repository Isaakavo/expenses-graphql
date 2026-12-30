export type BankFailureCode =
  | 'PAYMENT_REQUIRED'
  | 'ACCESS_REVOKED'
  | 'SETUP_TOKEN_REJECTED'
  | 'INVALID_CONNECT'
  | 'UNKNOWN_PROVIDER'
  | 'REQUEST_FAILED';

export class BankProviderFailure extends Error {
  readonly code: BankFailureCode;

  constructor(code: BankFailureCode, message: string) {
    super(message);
    this.name = 'BankProviderFailure';
    this.code = code;
  }
}
