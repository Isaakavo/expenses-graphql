import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { adaptCardDTO } from '../../adapters/card-adapter.js';
import { CardService } from '../../service/card-service.js';
import { textResponse, errorResponse } from '../utils.js';

export function registerCardTools(server: McpServer, userId: string) {
  server.registerTool(
    'list-cards',
    { description: 'List all payment cards' },
    async () => {
      try {
        const cards = await new CardService(userId).list();
        return textResponse(cards.map(adaptCardDTO));
      } catch (error) {
        return errorResponse(error.message);
      }
    }
  );
}
