import {
  SavingsFundSummary,
  SavingsMovement,
} from '../generated/graphql.js';
import { SavingsMovementDTO, SavingsSummaryDTO } from '../dto/index.js';
import { AMOUNT_SCALE, formatDecimal } from '../utils/decimal.js';
import { formatCurrency } from './income-adapter.js';

const formatCents = (cents: bigint) => formatCurrency(Number(formatDecimal(cents, AMOUNT_SCALE)));

export const adaptSavingsMovement = (
  movement: SavingsMovementDTO,
  today: string
): SavingsMovement => ({
  id: movement.id,
  fundId: movement.fundId,
  source: movement.source,
  direction: movement.direction,
  amount: movement.amount == null ? null : formatCents(movement.amount),
  date: movement.date,
  concept: movement.concept,
  comment: movement.comment,
  expenseId: movement.expenseId,
  goalId: movement.goalId,
  goalName: movement.goalName,
  transferId: movement.transferId,
  counterpartFundId: movement.counterpartFundId,
  exchangeRate: movement.exchangeRate == null ? null : Number(movement.exchangeRate),
  auto: movement.auto,
  scheduled: movement.date > today,
  editable: movement.editable,
});

export const adaptSavingsSummary = (summary: SavingsSummaryDTO): SavingsFundSummary => ({
  balance: formatCents(summary.balance),
  scheduled: formatCents(summary.scheduled),
  pendingRateCount: summary.pendingRateCount,
});
