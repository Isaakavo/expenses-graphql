import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

type ToolResult = Awaited<ReturnType<Client['callTool']>>;

export const connectClient = async (server: McpServer) => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
};

export const connectTools = (register: (server: McpServer) => void) => {
  const server = new McpServer({ name: 'test-server', version: '1.0.0' });
  register(server);
  return connectClient(server);
};

export const resultText = (result: ToolResult) => {
  const [first] = result.content as { type: string; text: string }[];
  return first.text;
};

export const resultJson = (result: ToolResult): unknown => JSON.parse(resultText(result));
