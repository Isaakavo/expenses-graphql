import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { sequelizeClient } from '../../database/client.js';
import { SavingsService } from '../../service/savings-service.js';
import { adaptSavingsFund } from '../../adapters/goal-adapter.js';
import {
  adaptSavingsMovement,
  adaptSavingsSummary,
} from '../../adapters/savings-adapter.js';
import { SavingsDirection, SavingsMovementKind } from '../../generated/graphql.js';
import { textResponse, errorResponse } from '../utils.js';

const dateSchema = z.string().describe('Date (yyyy-MM-dd)');
const commentSchema = z.string().optional().describe('Optional comment');

export function registerSavingsTools(server: McpServer, userId: string) {
  const service = () => new SavingsService(userId, sequelizeClient);

  server.registerTool(
    'list-savings-funds',
    {
      description:
        'List the savings funds with their balance (in the fund currency), scheduled movements and opening balance',
      inputSchema: {
        includeArchived: z.boolean().optional().describe('Also list archived funds'),
      },
    },
    async ({ includeArchived }) => {
      try {
        const savings = service();
        const funds = await savings.getFunds(includeArchived === true);
        const summaries = await funds.reduce(
          async (done, fund) => [...(await done), await savings.getSummary(fund.id)],
          Promise.resolve([] as Awaited<ReturnType<typeof savings.getSummary>>[])
        );
        return textResponse(
          funds.map((fund, index) => ({
            ...adaptSavingsFund(fund),
            summary: summaries[index] && adaptSavingsSummary(summaries[index]),
          }))
        );
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );

  server.registerTool(
    'get-savings-ledger',
    {
      description:
        'List every movement of a savings fund since its opening date: SAVINGS expenses, goal contributions and spending, reimbursements, deposits, withdrawals, interest, adjustments and transfers',
      inputSchema: { fundId: z.string().describe('Savings fund ID') },
    },
    async ({ fundId }) => {
      try {
        const savings = service();
        const { fund, movements } = await savings.getLedger(fundId);
        const today = savings.todayIso();
        return textResponse({
          fund: adaptSavingsFund(fund),
          movements: movements.map((movement) => adaptSavingsMovement(movement, today)),
        });
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );

  server.registerTool(
    'add-savings-movement',
    {
      description:
        'Record money that enters or leaves a savings fund outside the expenses: a deposit, a withdrawal (e.g. paying a card with savings), interest or an adjustment',
      inputSchema: {
        fundId: z.string().describe('Savings fund ID'),
        kind: z.enum(SavingsMovementKind).describe('DEPOSIT, WITHDRAWAL, INTEREST or ADJUSTMENT'),
        direction: z
          .enum(SavingsDirection)
          .optional()
          .describe('IN or OUT, required for ADJUSTMENT'),
        amount: z.number().positive().describe('Amount in the fund currency'),
        date: dateSchema,
        comment: commentSchema,
      },
    },
    async (input) => {
      try {
        const savings = service();
        return textResponse(adaptSavingsMovement(await savings.addMovement(input), savings.todayIso()));
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );

  server.registerTool(
    'transfer-savings',
    {
      description:
        'Move money between two savings funds. Between currencies, toAmount is what arrived; omitted, it is converted with the exchange rate of the date',
      inputSchema: {
        fromFundId: z.string().describe('Fund the money leaves'),
        toFundId: z.string().describe('Fund the money enters'),
        amount: z.number().positive().describe('Amount that leaves, in the source fund currency'),
        toAmount: z.number().positive().optional().describe('Amount that arrives, in the destination fund currency'),
        date: dateSchema,
        comment: commentSchema,
      },
    },
    async (input) => {
      try {
        const savings = service();
        const movements = await savings.transfer(input);
        return textResponse(movements.map((movement) => adaptSavingsMovement(movement, savings.todayIso())));
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );

  server.registerTool(
    'reconcile-savings-fund',
    {
      description:
        'Match a fund with the balance the bank shows: the difference is stored as INTEREST (only when the bank shows more) or as an ADJUSTMENT',
      inputSchema: {
        fundId: z.string().describe('Savings fund ID'),
        actualBalance: z.number().min(0).describe('Balance the bank shows, in the fund currency'),
        kind: z
          .enum([SavingsMovementKind.INTEREST, SavingsMovementKind.ADJUSTMENT])
          .describe('INTEREST when the bank shows more because of interest, otherwise ADJUSTMENT'),
        date: z.string().optional().describe('Date of the balance (yyyy-MM-dd), today when omitted'),
        comment: commentSchema,
      },
    },
    async (input) => {
      try {
        const savings = service();
        const movement = await savings.reconcile(input);
        return textResponse(
          movement ? adaptSavingsMovement(movement, savings.todayIso()) : 'The balance already matches'
        );
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );
}
