import { OperationError } from '../types';
import { bytesToLatin1, toBytes } from './bytes';

export const JSON_FORMATTERS: ReadonlySet<string> = new Set(['json-beautify', 'json-minify', 'sort-json-keys']);

// Only the original SDK string is literal text. Subsequent layers already carry bytes.
export function jsonInput(input: string, opId: string, isText: boolean): string {
  if (!isText || !JSON_FORMATTERS.has(opId) || !/^\s*[[{]/.test(input)) return input;
  return /[\u0080-\uffff]/.test(input) ? bytesToLatin1(toBytes(input)) : input;
}

export function parseJson(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch (error) {
    throw new OperationError(
      `Not valid JSON: ${error instanceof Error ? error.message : 'parse failed'}`,
    );
  }
}

// Match complete values only. JSON.parse must still reject malformed numbers like 01 or 1e.
const STRING_OR_NUMBER = /"(?:[^"\\]|\\[\s\S])*(?:"|\\?$)|(?<=^|[\s[:,])-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?=$|[\s,\]}])/g;

export function formatJson(input: string, indent = 0, sort?: (value: unknown) => unknown): string {
  // Numeric indexes follow their values through sorting without colliding with quoted IDs.
  const numbers: string[] = [];
  const indexed = input.replace(STRING_OR_NUMBER, (token) =>
    token.startsWith('"') ? token : String(numbers.push(token) - 1),
  );
  let value: unknown;
  try {
    value = parseJson(indexed);
  } catch (error) {
    // Numeric indexes can change offsets and the snippet in a parse error.
    if (indexed !== input) parseJson(input);
    throw error;
  }
  const formatted = JSON.stringify(sort ? sort(value) : value, null, indent);
  return formatted.replace(STRING_OR_NUMBER, (token) =>
    token.startsWith('"') ? token : numbers[Number(token)]!,
  );
}
