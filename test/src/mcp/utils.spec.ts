import { describe, it, expect } from 'vitest';
import { errorResponse, textResponse } from '../../../src/mcp/utils.js';

describe('textResponse', () => {
  it('returns the data as pretty-printed JSON text content', () => {
    expect(textResponse({ id: '1', total: '$10.00' })).toEqual({
      content: [{ type: 'text', text: '{\n  "id": "1",\n  "total": "$10.00"\n}' }],
    });
  });

  it('serializes plain strings as JSON strings', () => {
    expect(textResponse('done').content[0].text).toBe('"done"');
  });
});

describe('errorResponse', () => {
  it('prefixes the message and flags the result as an error', () => {
    expect(errorResponse('Expense not found')).toEqual({
      content: [{ type: 'text', text: 'Error: Expense not found' }],
      isError: true,
    });
  });
});
