import { describe, expect, it } from 'vitest';
import { bake } from '../index';
import { getOperation } from '../operations';
import type { Recipe } from '../types';

type Entry = string | [string, Record<string, string | number | boolean>];

function recipe(...entries: Entry[]): Recipe {
  return {
    id: 'test',
    name: 'test',
    steps: entries.map((entry, i) => {
      const [opId, overrides] = typeof entry === 'string' ? [entry, {}] : entry;
      const op = getOperation(opId);
      if (!op) throw new Error(`Unknown operation '${opId}'`);
      return {
        uid: `s${i}`,
        opId,
        args: op.args.map((a) => ({ ...a, value: overrides[a.name] ?? a.value })),
        disabled: false,
      };
    }),
  };
}

async function run(input: string, ...entries: Entry[]): Promise<string> {
  const result = await bake(input, recipe(...entries));
  if (result.error) throw new Error(`${String(entries[0])}: ${result.error.message}`);
  return result.output;
}

async function failure(input: string, ...entries: Entry[]): Promise<string> {
  const result = await bake(input, recipe(...entries));
  if (!result.error) throw new Error(`expected a failure, got '${result.output}'`);
  return result.error.message;
}

const format = (to: string): Entry => ['change-ip-format', { To: to }];

describe('change-ip-format', () => {
  it('reads back every form it writes', async () => {
    const decimal = await run('127.0.0.1', format('Decimal'));
    const hex = await run('127.0.0.1', format('Hexadecimal'));
    const octal = await run('127.0.0.1', format('Octal'));

    expect(decimal).toBe('2130706433');
    expect(hex).toBe('0x7f000001');
    expect(octal).toBe('017700000001');

    expect(await run(decimal, format('Dotted decimal'))).toBe('127.0.0.1');
    expect(await run(hex, format('Dotted decimal'))).toBe('127.0.0.1');
    expect(await run(octal, format('Dotted decimal'))).toBe('127.0.0.1');
  });

  it('refuses a number above the largest address instead of truncating it', async () => {
    expect(await failure('4294967296', format('Dotted decimal'))).toContain('above the largest');
    expect(await failure('99999999999', format('Dotted decimal'))).toContain('above the largest');
    expect(await run('4294967295', format('Dotted decimal'))).toBe('255.255.255.255');
  });

  it('refuses a dotted address whose octets are not decimal numbers', async () => {
    expect(await failure('1.2.3.', format('Decimal'))).toContain('not a decimal number');
    expect(await failure('...', format('Decimal'))).toContain('not a decimal number');
    expect(await failure('1e2.0.0.1', format('Decimal'))).toContain('not a decimal number');
    expect(await failure('256.0.0.1', format('Decimal'))).toContain('outside 0-255');
  });

  it('reads dotted octets in octal or hex the way a browser does', async () => {
    expect(await run('0177.0.0.1', format('Dotted decimal'))).toBe('127.0.0.1');
    expect(await run('0x7f.0.0.1', format('Dotted decimal'))).toBe('127.0.0.1');
    expect(await run('0177.0x0.00.01', format('Decimal'))).toBe('2130706433');
    expect(await run('010.0.0.1', format('Dotted decimal'))).toBe('8.0.0.1');
    expect(await run('192.168.0.1', format('Hexadecimal'))).toBe('0xc0a80001');
    expect(await failure('0400.0.0.1', format('Decimal'))).toContain('outside 0-255');
    expect(await failure('0x100.0.0.1', format('Decimal'))).toContain('outside 0-255');
  });

  it('reads a shorthand address the way a browser does', async () => {
    expect(await run('127.1', format('Dotted decimal'))).toBe('127.0.0.1');
    expect(await run('127.0.1', format('Dotted decimal'))).toBe('127.0.0.1');
    expect(await run('10.65535', format('Dotted decimal'))).toBe('10.0.255.255');
    expect(await run('192.168.257', format('Dotted decimal'))).toBe('192.168.1.1');
    expect(await run('0x7f.1', format('Decimal'))).toBe('2130706433');
    expect(await run('1.16777215', format('Hexadecimal'))).toBe('0x01ffffff');
    expect(await failure('1.16777216', format('Decimal'))).toContain('outside 0-16777215');
    expect(await failure('1.2.65536', format('Decimal'))).toContain('outside 0-65535');
    expect(await failure('256.1', format('Decimal'))).toContain('outside 0-255');
    expect(await failure('1.2.3.4.5', format('Decimal'))).toContain('not an IPv4 address');
    expect(await failure('127.', format('Decimal'))).toContain('not a decimal number');
  });

  it('refuses a leading-zero number with an 8 or 9 instead of reading it as decimal', async () => {
    expect(await failure('08.0.0.1', format('Decimal'))).toContain('octal');
    expect(await failure('0189', format('Dotted decimal'))).toContain('octal');
    expect(await run('0', format('Dotted decimal'))).toBe('0.0.0.0');
  });
});

describe('cidr-range', () => {
  it('still summarises a block unchanged', async () => {
    const summary = await run('10.0.0.0/24', 'cidr-range');
    expect(summary).toContain('Network:    10.0.0.0/24');
    expect(summary).toContain('Netmask:    255.255.255.0');
    expect(summary).toContain('Broadcast:  10.0.0.255');
    expect(summary).toContain('First host: 10.0.0.1');
    expect(summary).toContain('Last host:  10.0.0.254');
  });

  it('refuses an octet with a leading zero instead of reading it as decimal', async () => {
    expect(await failure('010.0.0.0/8', 'cidr-range')).toContain('leading zero');
    expect(await failure('192.168.001.0/24', 'cidr-range')).toContain('leading zero');
    expect(await run('10.0.0.0/8', 'cidr-range')).toContain('Network:    10.0.0.0/8');
    expect(await run('0.0.0.0/0', 'cidr-range')).toContain('Network:    0.0.0.0/0');
  });
});
