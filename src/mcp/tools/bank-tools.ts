import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { adaptBankConnection, adaptBankTransaction } from '../../adapters/bank-adapter.js';
import { sequelizeClient } from '../../database/client.js';
import { BankConnectionService } from '../../service/bank-connection-service.js';
import { BankInboxService } from '../../service/bank-inbox-service.js';
import { errorResponse, textResponse } from '../utils.js';

export function registerBankTools(server: McpServer, userId: string) {
  server.registerTool(
    'get-bank-connection',
    { description: 'Read the current bank connection status' },
    async () => {
      try {
        const current = await new BankConnectionService(userId).getConnection();
        return textResponse(current && adaptBankConnection(current.connection, current.accounts));
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );

  server.registerTool(
    'bank-inbox-count',
    { description: 'Count bank transactions waiting for review' },
    async () => {
      try {
        const count = await new BankInboxService(userId, sequelizeClient).count();
        return textResponse({ count });
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );

  server.registerTool(
    'list-bank-inbox',
    { description: 'List bank transactions waiting for review' },
    async () => {
      try {
        const rows = await new BankInboxService(userId, sequelizeClient).list();
        return textResponse(rows.map(adaptBankTransaction));
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );
}
