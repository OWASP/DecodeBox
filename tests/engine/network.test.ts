import { describe, expect, it } from 'vitest';
import { extractIndicators } from '../../src/engine/analysis/indicators';
import { identifyArtefact } from '../../src/engine/detection/artefacts';
import { bake } from '../../src/engine/index';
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

describe('IPv6 extraction', () => {
  const indicators = (text: string) =>
    extractIndicators(text, 0, 'Input').filter((indicator) => indicator.kind === 'ipv6');

  async function check(text: string, expected: string[]) {
    expect.soft(indicators(text).map((i) => i.value)).toEqual(expected);
    expect.soft(await run(text, ['extract-ipv6', { Unique: false }])).toBe(expected.join('\n') || '(nothing found)');
  }

  it.each([
    '::1', '::', '2001:db8::', '::ffff:192.0.2.1', 'fe80::1', '2001:db8::1',
    '2001:0db8:0000:0000:0000:ff00:0042:8329', '2001:db8:0:0:0:ff00:42:8329',
    '1:2:3:4:5:6:7:8', '1:2:3:4:5:6:7::', '::1:2:3:4:5:6:7',
    '::192.0.2.1', '2001:db8::192.0.2.1', 'FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF',
  ])('recognises the complete address %s', async (address) => {
    await check(address, [address]);
    expect(identifyArtefact(address).map((m) => m.name)).toContain('IPv6 address');
  });

  it.each([
    '2001:db8:::1', '1:2:3:4:5:6:7::8', '12345:db8::1', '1::2::3', ':::', ':::1', '1:::',
    '2001:db8::1::2', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7', '2001:db8:zzzz::1',
    '::ffff:192.0.2.256', '::ffff:999.999.999.999', '::ffff:192.0.2', '::ffff:192.0.02.1',
    '11:02:14', '12:34:56', '00:00:00', 'AA:BB:CC:DD:EE:FF', '00:11:22:33:44:55',
    '16:9', '4:3', '192.0.2.1', 'ordinary text', '',
  ])('does not report IPv6 fragments in "%s"', async (text) => {
    await check(text, []);
    expect(identifyArtefact(text).map((m) => m.name)).not.toContain('IPv6 address');
  });

  it.each<[string, string[]]>([
    ['peer:fe80::1', ['fe80::1']],
    ['src:2001:db8::1', ['2001:db8::1']],
    ['[src:fe80::1]', ['fe80::1']],
    ['(peer:fe80::1)', ['fe80::1']],
    ['[src:fe80::1 dst:fe80::2]', ['fe80::1', 'fe80::2']],
    ['src:::1', ['::1']],
    ['peer:::ffff:192.0.2.1', ['::ffff:192.0.2.1']],
    ['(dst:::1) [source:::]', ['::1', '::']],
    ['[unknown:fe80::1] (zzzz:::1) [xsrc:::1]', []],
    ['src::1 dst::::1 [peer:1::2::3] (addr:2001:db8:::1)', []],
    ['zzzz:fe80::1', []],
    ['zzzz: fe80::1', ['fe80::1']],
    ['zzzz:[fe80::1]', ['fe80::1']],
    ['unknown:2001:db8::1 randomlabel:fe80::1 notpeer:fe80::1 xsrc:2001:db8::1 peerextra:fe80::1', []],
    ['unknown:\t2001:db8::1 unknown:[2001:db8::1]', ['2001:db8::1', '2001:db8::1']],
    ['SOURCE:2001:db8:0:0:0:0:0:1;destination:fe80::1', ['2001:db8:0:0:0:0:0:1', 'fe80::1']],
    ['addr:fe80::1,unknown:fe80::2;Dst:fe80::3', ['fe80::1', 'fe80::3']],
    ['face:fe80::1 dead:beef::2', ['face:fe80::1', 'dead:beef::2']],
    ['ping fe80::1: no route', ['fe80::1']],
    ['Connection from 2001:db8::1: refused', ['2001:db8::1']],
    ['src:2001:db8::1 dst:fe80::2', ['2001:db8::1', 'fe80::2']],
    ['inet6 addr:fe80::1/64', ['fe80::1']],
    ['peer:FE80::1: ::ffff:192.0.2.1:', ['FE80::1', '::ffff:192.0.2.1']],
    ['src:2001:db8:: 1:2:3:4:5:6:7:8:', ['2001:db8::', '1:2:3:4:5:6:7:8']],
    ['https://[invalid:fe80::1]/ [zzzz:2001:db8::1] fe80::1:2::3', []],
    ['12345:fe80::1 abcde:fe80::1 2001:zzzz:fe80::1 :fe80::1', []],
    ['src:2001:db8:::1 dst:1::2::3 fe80::1:zzzz fe80::1:: ::1[:]bad', []],
  ])('distinguishes labels and log punctuation from address groups in %s', async (text, expected) => {
    await check(text, expected);
  });

  it('finds adjacent labelled fields without splitting a malformed address', async () => {
    await check('src:fe80::1,dst:fe80::2;addr:2001:db8::1/64', ['fe80::1', 'fe80::2', '2001:db8::1']);
    await check('src:1::2::3,destination:fe80::2;source:12345:db8::1', ['fe80::2']);
  });

  it('keeps short compressed addresses and the shortest uncompressed form', async () => {
    await check('1:2:3 :: ::1 1:2:3:4:5:6:7:8', ['::', '::1', '1:2:3:4:5:6:7:8']);
    expect(await failure(':1:2:3:4:5:6:7', 'expand-ipv6')).toBe("'' is not a valid IPv6 group.");
  });

  it('keeps malformed input errors for expansion and compression', async () => {
    for (const op of ['expand-ipv6', 'compress-ipv6']) {
      expect(await failure('1:2:3', op)).toBe('A full IPv6 address needs eight groups.');
      expect(await failure('1::2::3', op)).toBe('An IPv6 address may contain only one "::".');
      expect(await failure('fe80::1:', op)).toBe("'' is not a valid IPv6 group.");
      expect(await failure('::ffff:192.0.2.256', op)).toBe("'192.0.2.256' is not an IPv4 address.");
    }
  });

  it('keeps addresses separate from punctuation, brackets and ports', async () => {
    await check(
      '[::1] (::1) [2001:db8::1] [2001:db8::1]:443 https://[2001:db8::1]:443/path',
      ['::1', '::1', '2001:db8::1', '2001:db8::1', '2001:db8::1'],
    );
    await check('Address: 2001:db8::1, ::1. IPv6 = fe80::1', ['2001:db8::1', '::1', 'fe80::1']);
  });

  it('skips malformed tokens in prose without losing nearby addresses', async () => {
    await check(
      'Client ::1 connected to [2001:db8::1]:443. Invalid 2001:db8:::1. ' +
        'Mapped ::ffff:192.0.2.1 observed at 11:02:14. Malformed 12345:db8::1. Interface fe80::1.',
      ['::1', '2001:db8::1', '::ffff:192.0.2.1', 'fe80::1'],
    );
  });

  it('preserves spelling and order, removing duplicates only when requested', async () => {
    const text = 'FE80::1 ::1 FE80::1 fe80::1';
    expect(await run(text, 'extract-ipv6')).toBe('FE80::1\n::1\nfe80::1');
    expect(await run(text, ['extract-ipv6', { Unique: false }])).toBe(text.replaceAll(' ', '\n'));
  });

  it.each(['::1[:]::2', '::1[:]\\::2', '2001:db8[:]fe80::1', '::1[:]zzzz', 'zzzz(:)fe80::1', '::1{:}bad'])(
    'does not split partially defanged IPv6 tokens at a colon in %s',
    async (text) => check(text, []),
  );

  it('keeps refanging explicit and still finds separate addresses', async () => {
    await check('2001[:]db8::1 [::2] ::1[:] ::3', ['::2', '::3']);
    expect(await run('2001[:]db8::1', 'refang', 'extract-ipv6')).toBe('2001:db8::1');
  });

  it('allows sentence-ending ellipses without accepting broken dotted tails', async () => {
    await check('::1... 2001:db8::1… ::ffff:192.0.2.1...', ['::1', '2001:db8::1', '::ffff:192.0.2.1']);
    await check('::1...2 ::ffff:192..0.2.1 ::ffff:192.0.2.1...256', []);
  });

  it('does not truncate a mapped address at a defanged dot', async () => {
    await check('::ffff:192[.]0[.]2[.]1 ::ffff:192(.)0(.)2(.)1 ::ffff:192{.}0{.}2{.}1', []);
  });

  it('does not treat the end of the analysis sample as a token boundary', () => {
    const text = '::1'.padStart(256 * 1024) + '2345';
    expect(indicators(text)).toEqual([]);
    expect(indicators('::1'.padStart(256 * 1024) + '...2')).toEqual([]);
    expect(indicators('::1'.padStart(256 * 1024) + '. next')[0]?.value).toBe('::1');
  });

  it('defangs colons and still reports the embedded IPv4 separately', async () => {
    const text = '::ffff:192.0.2.1';
    const defanged = '[:][:]ffff[:]192.0.2.1';
    expect(indicators(text)[0]?.defanged).toBe(defanged);
    expect(await run(defanged, 'refang')).toBe(text);
    expect(extractIndicators(text, 0, 'Input').find((i) => i.kind === 'ipv4')?.value).toBe('192.0.2.1');
  });
});
