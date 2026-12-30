import { GraphQLError } from 'graphql';
import {
  BankAccountSet,
  BankProviderFailure,
  getBankProvider,
  unixAtBankMidnight,
} from '../clients/bank/index.js';
import { logger } from '../logger.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { Card } from '../models/card.js';
import { BankAccountRepository } from '../repository/bank-account-repository.js';
import { BankConnectionRepository } from '../repository/bank-connection-repository.js';
import { BankSyncRequestRepository } from '../repository/bank-sync-request-repository.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { CardRepository } from '../repository/card-repository.js';
import { assertBankConnectAvailable } from '../utils/bank-access.js';
import { bankAccountKind, isSupportedBankCurrency } from '../utils/bank-account-kind.js';
import {
  isUniqueViolation,
  statusAfterBankFetch,
  UNREVIEWED_BANK_STATUSES,
} from '../utils/bank-connection.js';
import {
  bankAccountNotFound,
  bankNeedsAttention,
  bankNotConnected,
  graphqlErrorForBankFailure,
} from '../utils/bank-errors.js';
import { writeLastErrors } from '../utils/bank-last-errors.js';
import { httpStatusForBankFailure, outcomeForBankErrors } from '../utils/bank-sync.js';
import { cardNotFound, cardNotTracked } from '../utils/card-errors.js';
import { conflictError } from '../utils/conflict-error.js';
import { assertIsoDate } from '../utils/iso-date.js';
import { sealSecret } from '../utils/secret-box.js';
import { validationError } from '../utils/validation-error.js';

export class BankConnectionService {
  private connections: BankConnectionRepository;
  private accounts: BankAccountRepository;
  private transactions: BankTransactionRepository;
  private requests: BankSyncRequestRepository;
  private cards: CardRepository;

  constructor(private userId: string) {
    this.connections = new BankConnectionRepository(userId);
    this.accounts = new BankAccountRepository(userId);
    this.transactions = new BankTransactionRepository(userId);
    this.requests = new BankSyncRequestRepository(userId);
    this.cards = new CardRepository(userId);
  }

  async getConnection(): Promise<{ connection: BankConnection; accounts: BankAccount[] } | null> {
    const connection = await this.connections.findCurrent();
    if (!connection) {
      return null;
    }
    return { connection, accounts: await this.accounts.listForConnection(connection.id) };
  }

  async connectSimplefin(
    setupToken: string,
    importStartDate: string
  ): Promise<{ connection: BankConnection; accounts: BankAccount[] }> {
    assertBankConnectAvailable();
    const startDate = assertIsoDate(importStartDate, 'importStartDate');
    const token = setupToken.trim();
    if (token === '') {
      throw validationError('setupToken is required', 'setupToken');
    }
    if (await this.connections.findLive()) {
      throw conflictError('Disconnect the current bank before connecting another');
    }

    const provider = getBankProvider();
    let credential: string;
    try {
      credential = (await provider.connect({ provider: 'simplefin', setupToken: token })).credential;
    } catch (error) {
      throw this.connectFailure(error);
    }

    const sealed = sealSecret(credential);
    let connection: BankConnection;
    try {
      connection = await this.connections.create({
        credentialCiphertext: sealed.ciphertext,
        credentialIv: sealed.iv,
        credentialAuthTag: sealed.authTag,
        keyVersion: sealed.keyVersion,
        importStartDate: startDate,
        status: 'ACTIVE',
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictError('Disconnect the current bank before connecting another');
      }
      throw error;
    }

    const recorded = await this.requests.create({
      connectionId: connection.id,
      kind: 'BACKFILL',
    });
    let fetched: BankAccountSet | null = null;
    try {
      fetched = await provider.fetchAccounts({ credential }, { mode: 'balances' });
      await this.requests.updateHttpStatus(recorded.id, 200);
    } catch (error) {
      const failure = error instanceof BankProviderFailure ? error : null;
      await this.requests.updateHttpStatus(
        recorded.id,
        failure ? httpStatusForBankFailure(failure.code) : null
      );
      await this.recordFetchFailure(connection.id, error);
    }
    if (fetched) {
      try {
        await this.storeAccounts(connection.id, fetched);
      } catch (error) {
        logger.error(`Bank account store failed for connection ${connection.id}`);
        throw error;
      }
    }

    logger.info(`Connected bank for user ${this.userId}`);
    const stored = await this.connections.find(connection.id);
    return {
      connection: stored ?? connection,
      accounts: await this.accounts.listForConnection(connection.id),
    };
  }

  async updateImportStart(
    importStartDate: string
  ): Promise<{ connection: BankConnection; accounts: BankAccount[] }> {
    const startDate = assertIsoDate(importStartDate, 'importStartDate');
    const connection = await this.requireLive();
    const updated = await BankConnection.sequelize.transaction(async (transaction) => {
      if (startDate > connection.importStartDate) {
        const accounts = await this.accounts.listForConnection(connection.id, transaction);
        await this.transactions.ignoreReviewBefore(
          accounts.map((account) => account.id),
          startDate,
          transaction
        );
      }
      return this.connections.update(
        connection.id,
        startDate < connection.importStartDate
          ? { importStartDate: startDate, syncedThrough: null, historyDeliveredFrom: null }
          : { importStartDate: startDate },
        transaction
      );
    });
    return {
      connection: updated ?? connection,
      accounts: await this.accounts.listForConnection(connection.id),
    };
  }

  async updateAccount(input: {
    accountId: string;
    cardId?: string | null;
    importEnabled: boolean;
  }): Promise<BankAccount> {
    const connection = await this.requireLive();
    const account = await this.accounts.find(input.accountId);
    if (!account || account.connectionId !== connection.id) {
      throw bankAccountNotFound();
    }
    const cardId = input.cardId ?? null;
    if (cardId) {
      await this.assertMapping(connection.id, account, cardId);
    }
    const opensHistory =
      (account.cardId == null && cardId != null) || (!account.importEnabled && input.importEnabled);
    const updated = await BankConnection.sequelize.transaction(async (transaction) => {
      const saved = await this.accounts.update(
        account.id,
        { cardId, importEnabled: input.importEnabled },
        transaction
      );
      if (saved && opensHistory) {
        await this.connections.update(
          connection.id,
          { syncedThrough: null, historyDeliveredFrom: null },
          transaction
        );
      }
      return saved;
    });
    if (!updated) {
      throw bankAccountNotFound();
    }
    return updated;
  }

  async disconnect(deleteUnreviewed: boolean): Promise<boolean> {
    const connection = await this.connections.findCurrent();
    if (!connection) {
      throw bankNotConnected();
    }
    await BankConnection.sequelize.transaction(async (transaction) => {
      const accounts = await this.accounts.listForConnection(connection.id, transaction);
      const accountIds = accounts.map((account) => account.id);
      if (deleteUnreviewed) {
        await this.transactions.deleteForAccounts(
          accountIds,
          [...UNREVIEWED_BANK_STATUSES],
          transaction
        );
      }
      await Promise.all(
        accounts.flatMap((account) =>
          account.cardId == null
            ? []
            : [this.transactions.copyCardIdIfMissing(account.id, account.cardId, transaction)]
        )
      );
      await Promise.all(accounts.map((account) => this.accounts.delete(account.id, transaction)));
      await this.connections.delete(connection.id, transaction);
    });
    logger.info(`Disconnected bank for user ${this.userId}`);
    return true;
  }

  private async requireLive(): Promise<BankConnection> {
    const connection = await this.connections.findLive();
    if (!connection) {
      throw bankNotConnected();
    }
    return connection;
  }

  private connectFailure(error: unknown): GraphQLError {
    if (error instanceof BankProviderFailure) {
      if (error.code === 'INVALID_CONNECT') {
        return validationError('setupToken is not a valid bank setup token', 'setupToken');
      }
      return graphqlErrorForBankFailure(error.code);
    }
    return bankNeedsAttention();
  }

  private async storeAccounts(connectionId: string, fetched: BankAccountSet): Promise<void> {
    const outcome = outcomeForBankErrors(fetched.errors);
    if (outcome.logApiError) {
      logger.error('Bank provider failure gen.api');
    }
    await BankConnection.sequelize.transaction(async (transaction) => {
      await Promise.all(
        fetched.accounts
          .filter(
            (account) =>
              isSupportedBankCurrency(account.currency) && bankAccountKind(account.name) !== 'savings'
          )
          .map((account) =>
            this.accounts.create(
              {
                connectionId,
                providerAccountId: account.id,
                name: account.name,
                currency: 'USD',
                balanceCents: account.balanceCents.toString(),
                balanceAt: new Date(unixAtBankMidnight(account.balanceOn) * 1000),
                importEnabled: true,
              },
              transaction
            )
          )
      );
      if (outcome.messages.length > 0) {
        await this.connections.update(
          connectionId,
          {
            lastErrors: writeLastErrors(outcome.messages),
            ...(outcome.status && { status: outcome.status }),
          },
          transaction
        );
      }
    });
  }

  private async recordFetchFailure(connectionId: string, error: unknown): Promise<void> {
    const failure = error instanceof BankProviderFailure ? error : null;
    await this.connections.update(connectionId, {
      status: failure ? statusAfterBankFetch(failure.code) : 'NEEDS_ATTENTION',
      lastErrors: writeLastErrors([failure?.message ?? 'Bank request failed']),
    });
  }

  private async assertMapping(
    connectionId: string,
    account: BankAccount,
    cardId: string
  ): Promise<void> {
    const card = await this.cards.find(cardId);
    if (!card || card.archivedAt) {
      throw card ? validationError('cardId is not an active card', 'cardId') : cardNotFound();
    }
    if (card.currency && card.currency !== 'USD') {
      throw validationError('cardId must be a USD card', 'cardId');
    }
    this.assertAccountFitsCard(account.name, card);
    const taken = await this.accounts.findByCardId(connectionId, cardId);
    if (taken && taken.id !== account.id) {
      throw conflictError('That card is already mapped to another bank account');
    }
  }

  private assertAccountFitsCard(accountName: string, card: Card): void {
    const kind = bankAccountKind(accountName);
    if (kind === 'savings') {
      throw validationError('Savings accounts are not connected in this version', 'accountId');
    }
    if (card.isDebit) {
      if (kind === 'credit') {
        throw validationError('A credit account maps only to a credit card', 'cardId');
      }
      return;
    }
    if (kind === 'debit') {
      throw validationError('A debit account maps only to the debit card', 'cardId');
    }
    if (!card.paymentMode) {
      throw cardNotTracked();
    }
  }
}
