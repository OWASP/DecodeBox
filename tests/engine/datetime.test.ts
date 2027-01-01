import { describe, expect, it } from 'vitest';
import { bake, renderText } from '../../src/engine/index';
import { getOperation } from '../../src/engine/operations';
import type { Recipe } from '../../src/engine/types';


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
  return renderText(result.output);
}

describe('Windows FILETIME', () => {
  it('recognises digit-only hexadecimal output by its prefix in Auto mode', async () => {
    const date = '1601-01-01T00:00:01.000Z';
    const hex = await run(date, ['to-filetime', { Output: 'Hexadecimal' }]);
    expect(hex).toBe('0x989680');
    expect(await run(hex, 'from-filetime')).toContain(date);
    expect(await run('0X989680', 'from-filetime')).toContain(date);
    expect(await run('10000000', 'from-filetime')).toContain(date);
  });

  it('respects explicit FILETIME formats even when the digits are ambiguous', async () => {
    expect(await run('989680', ['from-filetime', { 'Input format': 'Hexadecimal' }])).toContain(
      '1601-01-01T00:00:01.000Z',
    );
    expect(await run('0x989680', ['from-filetime', { 'Input format': 'Decimal' }])).toContain(
      '1601-01-01T00:00:00.098Z',
    );
  });

  it('keeps the milliseconds in both directions', async () => {
    expect(await run('2025-01-01T00:00:00.123Z', 'to-filetime')).toBe('133801632001230000');
    expect(await run('2025-01-01T00:00:00.123Z', ['to-filetime', { Output: 'Hexadecimal' }])).toBe(
      '0x1db5be019cd04b0',
    );
    expect(await run('133801632001234567', 'from-filetime')).toContain(
      '2025-01-01T00:00:00.123Z',
    );
    expect(await run('116444736001234567', 'from-filetime')).toContain(
      '1970-01-01T00:00:00.123Z',
    );
  });
});

describe('Translate DateTime Format', () => {
  it.each(['29/02/2023', '31/04/2024', '00/01/2024', '01/13/2024'])(
    'rejects %s instead of rolling into another month',
    async (date) => {
      const result = await bake(`${date} 12:00:00`, recipe('translate-datetime-format'));
      expect(result.error?.message).toMatch(/not a real date/);
    },
  );

  it('preserves four-digit years below 0100', async () => {
    expect(await run('01/01/0099 12:00:00', 'translate-datetime-format')).toContain('January 0099');
  });

  it.each(['01/04/1999 24:00:00', '01/04/1999 12:60:00', '01/04/1999 12:00:60'])(
    'rejects %s instead of rolling into another time',
    async (time) => {
      const result = await bake(time, recipe('translate-datetime-format'));
      expect(result.error?.message).toMatch(/not a real time/);
    },
  );

  it('rejects an out-of-range 12-hour clock hour', async () => {
    const result = await bake(
      '01/04/1999 13:30:00 PM',
      recipe(['translate-datetime-format', { 'Input format string': 'DD/MM/YYYY hh:mm:ss A' }]),
    );
    expect(result.error?.message).toMatch(/not a real time/);
  });

  it('accepts leap day and lets an offset move it across midnight', async () => {
    expect(await run('29/02/2024 12:00:00', 'translate-datetime-format')).toContain('29th February 2024');
    expect(
      await run('29/02/2024 23:30:00 -02:00', [
        'translate-datetime-format',
        { 'Input format string': 'DD/MM/YYYY HH:mm:ss Z', 'Output format string': 'YYYY-MM-DD HH:mm:ss' },
      ]),
    ).toBe('2024-03-01 01:30:00');
  });

  it('matches the published vectors', async () => {
    expect(await run('01/04/1999 22:33:01', 'translate-datetime-format')).toBe(
      'Thursday 1st April 1999 22:33:01 +00:00 UTC',
    );
    expect(
      await run('01/04/1999 22:33:01', [
        'translate-datetime-format',
        { 'Output timezone': 'US/Eastern' },
      ]),
    ).toBe('Thursday 1st April 1999 17:33:01 -05:00 EST');
  });

  it('uses the offset a zone had at that date, not the one it has now', async () => {
    expect(
      await run('01/07/1999 22:33:01', [
        'translate-datetime-format',
        { 'Output timezone': 'US/Eastern' },
      ]),
    ).toBe('Thursday 1st July 1999 18:33:01 -04:00 EDT');
  });

  it('reads a time in one zone and writes it in another', async () => {
    expect(
      await run('2024-06-01 12:00:00', [
        'translate-datetime-format',
        {
          'Input format string': 'YYYY-MM-DD HH:mm:ss',
          'Input timezone': 'Europe/London',
          'Output format string': 'YYYY-MM-DD HH:mm:ss',
          'Output timezone': 'UTC',
        },
      ]),
    ).toBe('2024-06-01 11:00:00');
  });

  it('reads and writes Unix timestamps', async () => {
    expect(
      await run('1000000000', [
        'translate-datetime-format',
        { 'Input format string': 'X', 'Output format string': 'YYYY-MM-DDTHH:mm:ssZ' },
      ]),
    ).toBe('2001-09-09T01:46:40+00:00');
  });

  it('says plainly when the input does not match the format', async () => {
    const result = await bake('1234567890', recipe('translate-datetime-format'));
    expect(result.error?.message).toMatch(/does not match the format/);
  });
});

describe('DateTime Delta', () => {
  it('rejects an invalid starting date before adding days', async () => {
    const result = await bake('31/04/2024 12:00:00', recipe(['datetime-delta', { Days: 1 }]));
    expect(result.error?.message).toMatch(/not a real date/);
  });

  it('adds and subtracts an interval', async () => {
    expect(
      await run('01/04/1999 22:33:01', ['datetime-delta', { Days: 1, Hours: 2 }]),
    ).toBe('03/04/1999 00:33:01');
    expect(
      await run('01/04/1999 22:33:01', [
        'datetime-delta',
        { 'Time operation': 'Subtract', Hours: 23 },
      ]),
    ).toBe('31/03/1999 23:33:01');
  });
});

describe('From UNIX Timestamp', () => {
  it('reads seconds with a fractional part as seconds', async () => {
    expect(await run('1700000000', 'from-unix-timestamp')).toContain('2023-11-14T22:13:20.000Z');
    expect(await run('1700000000.5', 'from-unix-timestamp')).toContain('2023-11-14T22:13:20.500Z');
    expect(await run('1700000000.123456', 'from-unix-timestamp')).toContain(
      '2023-11-14T22:13:20.123Z',
    );
    expect(await run('1700000000123', 'from-unix-timestamp')).toContain('2023-11-14T22:13:20.123Z');
    expect(await run('1700000000123456', 'from-unix-timestamp')).toContain(
      '2023-11-14T22:13:20.123Z',
    );
  });

  it('measures scientific notation by its value', async () => {
    expect(await run('1.700000000123e12', 'from-unix-timestamp')).toContain(
      '2023-11-14T22:13:20.123Z',
    );
    expect(await run('1.7E9', 'from-unix-timestamp')).toContain('2023-11-14T22:13:20.000Z');
    expect(await run('17000000001.23e-1', 'from-unix-timestamp')).toContain(
      '2023-11-14T22:13:20.123Z',
    );
    expect(await run('1.700000000123456e15', 'from-unix-timestamp')).toContain(
      '2023-11-14T22:13:20.123Z',
    );
  });

  it('reads negative fractional timestamps as seconds', async () => {
    expect(await run('-1.5', 'from-unix-timestamp')).toContain('1969-12-31T23:59:58.500Z');
    expect(await run('-1000000000.25', 'from-unix-timestamp')).toContain(
      '1938-04-24T22:13:19.750Z',
    );
  });

  it('reads milliseconds with a fractional part as milliseconds', async () => {
    expect(await run('1700000000123.5', 'from-unix-timestamp')).toContain(
      '2023-11-14T22:13:20.123Z',
    );
    expect(await run('-1700000000123.5', 'from-unix-timestamp')).toContain(
      '1916-02-18T01:46:39.877Z',
    );
  });

  it('uses the selected unit instead of guessing', async () => {
    expect(await run('1700000000.5', ['from-unix-timestamp', { Units: 'Milliseconds' }])).toContain(
      '1970-01-20T16:13:20.000Z',
    );
    expect(await run('1.7e3', ['from-unix-timestamp', { Units: 'Seconds' }])).toContain(
      '1970-01-01T00:28:20.000Z',
    );
    expect(await run('1700000000123', ['from-unix-timestamp', { Units: 'Seconds' }])).toContain(
      '+055840-',
    );
    expect(
      await run('1.700000000123456e15', ['from-unix-timestamp', { Units: 'Microseconds' }]),
    ).toContain('2023-11-14T22:13:20.123Z');
  });
});
