import {
  SavingsDirection,
  SavingsMovementSource,
} from '../generated/graphql.js';
import { SavingsFundDTO } from './goal-dto.js';

export type SavingsMovementDTO = {
  id: string;
  fundId: string;
  source: SavingsMovementSource;
  direction: SavingsDirection;
  amount: bigint | null;
  date: string;
  concept: string | null;
  comment: string | null;
  expenseId: string | null;
  goalId: string | null;
  goalName: string | null;
  transferId: string | null;
  counterpartFundId: string | null;
  exchangeRate: string | null;
  auto: boolean;
  editable: boolean;
  createdAt: Date;
};

export type SavingsSummaryDTO = {
  balance: bigint;
  scheduled: bigint;
  pendingRateCount: number;
};

export type SavingsLedgerDTO = {
  fund: SavingsFundDTO;
  movements: SavingsMovementDTO[];
};
