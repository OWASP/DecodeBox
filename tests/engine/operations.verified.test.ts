import { describe, expect, it } from 'vitest';
import { bake, encodeInput, renderText } from '../../src/engine/index';
import { getOperation, TEXT_OPERATION_IDS } from '../../src/engine/operations';
import { rewrap } from '../../src/engine/core/rewrap';
import { tryDecodeUtf8 } from '../../src/engine/core/bytes';
import { MAX_OUTPUT } from '../../src/engine/runtime/limits';
import type { Recipe, RecipeStep } from '../../src/engine/types';

type Value = string | number | boolean;
type Entry = string | [string, Record<string, Value>];

function step(entry: Entry, i: number): RecipeStep {
  const [opId, overrides] = typeof entry === 'string' ? [entry, {}] : entry;
  const op = getOperation(opId);
  if (!op) throw new Error(`Unknown operation '${opId}'`);
  return {
    uid: `s${i}`,
    opId,
    args: op.args.map((a) => ({ ...a, value: overrides[a.name] ?? a.value })),
    disabled: false,
  };
}

function recipe(entries: Entry[]): Recipe {
  return { id: 'verified', name: 'verified', steps: entries.map(step) };
}

async function bytesOut(bytes: string, ...entries: Entry[]): Promise<string> {
  const result = await bake(bytes, recipe(entries));
  if (result.error) throw new Error(`${JSON.stringify(entries[0])}: ${result.error.message}`);
  return result.output;
}

async function text(input: string, ...entries: Entry[]): Promise<string> {
  return renderText(await bytesOut(encodeInput(input, 'UTF-8'), ...entries));
}

async function refusal(input: string, ...entries: Entry[]): Promise<string> {
  const result = await bake(encodeInput(input, 'UTF-8'), recipe(entries));
  return result.error?.message ?? '';
}

const fromHex = (hex: string): string =>
  (hex.replace(/\s+/g, '').match(/../g) ?? []).map((b) => String.fromCharCode(parseInt(b, 16))).join('');

const toHex = (bytes: string): string =>
  Array.from(bytes, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

async function roundTrip(input: string, forward: Entry, inverse: Entry): Promise<string> {
  return text(input, forward, inverse);
}

describe('text and encoding operations give the published answers', () => {
  it('Punycode converts an internationalised domain both ways', async () => {
    expect(await text('münchen.de', 'to-punycode')).toBe('xn--mnchen-3ya.de');
    expect(await text('xn--mnchen-3ya.de', 'from-punycode')).toBe('münchen.de');
  });

  it('Base45 matches the RFC 9285 examples', async () => {
    expect(await text('AB', 'to-base45')).toBe('BB8');
    expect(await text('Hello!!', 'to-base45')).toBe('%69 VD92EX0');
    expect(await text('ietf!', 'to-base45')).toBe('QED8WEX0');
    expect(await text('QED8WEX0', 'from-base45')).toBe('ietf!');
    expect(await text('%69 VD92EX0', 'from-base45')).toBe('Hello!!');
  });

  it('Quoted-printable decodes escapes and soft line breaks', async () => {
    expect(await text('caf=C3=A9 a=3Db', 'from-quoted-printable')).toBe('café a=b');
    expect(await text('abc=\r\ndef', 'from-quoted-printable')).toBe('abcdef');
  });

  it('Quoted-printable refuses an escape cut short at the end of input', async () => {
    expect(await refusal('abc=', 'from-quoted-printable')).toMatch(
      /is not a valid quoted-printable escape/,
    );
    expect(await refusal('abc=4', 'from-quoted-printable')).toMatch(
      /is not a valid quoted-printable escape/,
    );
    expect(await refusal('abc=4Z', 'from-quoted-printable')).toMatch(
      /is not a valid quoted-printable escape/,
    );
    expect(await text('abc=41', 'from-quoted-printable')).toBe('abcA');
    expect(await text('abc=\r\n', 'from-quoted-printable')).toBe('abc');
  });

  it('UUencode writes the standard body and reads it back', async () => {
    const encoded = await text('Cat', 'to-uuencode');
    expect(encoded).toContain('#0V%T');
    expect(await roundTrip('Cat and dog, 123!', 'to-uuencode', 'from-uuencode')).toBe('Cat and dog, 123!');
  });

  it('UUdecode keeps the last bytes of a line whose trailing spaces were stripped', async () => {
    expect(await text('begin 644 f\n%2&5L;&\\ \n`\nend', 'from-uuencode')).toBe('Hello');
    expect(await text('begin 644 f\n%2&5L;&\\\n`\nend', 'from-uuencode')).toBe('Hello');
    expect(toHex(await bytesOut('begin 644 f\n#0P\n`\nend', 'from-uuencode'))).toBe('430000');
  });

  it('UUdecode stops at the output limit instead of filling memory', () => {
    const lines = Math.floor(MAX_OUTPUT / 63) + 1;
    const input = 'begin 644 f\n' + '_\n'.repeat(lines) + '`\nend';
    expect(() => getOperation('from-uuencode')!.run(input, [])).toThrow(/processing limit/);
  });

  it('Charcode turns characters into numbers and back', async () => {
    const codes = await text('Hi', ['to-charcode', { Base: '16' }]);
    expect(codes).toMatch(/48/);
    expect(codes).toMatch(/69/);
    expect(await roundTrip('Hello', ['to-charcode', { Base: '10' }], ['from-charcode', { Base: '10' }])).toBe('Hello');
  });

  it.each([
    ['10', '65, +066\n67', 'ABC'],
    ['16', '41 0x41 0X41 4a 4B', 'AAAJK'],
    ['16', '+0x41 +0X41 -0x0', 'AA\0'],
    ['2', '1000001', 'A'],
    ['8', '101', 'A'],
  ])('From Charcode decodes base-%s input %s', async (base, input, expected) => {
    expect(await text(input, ['from-charcode', { Base: base }])).toBe(expected);
  });

  it.each([
    ['10', '65xyz', '65xyz'],
    ['16', '41ZZ', '41ZZ'],
    ['16', '0x', '0x'],
    ['16', '00x41', '00x41'],
    ['2', '102', '102'],
    ['8', '101x', '101x'],
    ['10', '65 66 67xyz', '67xyz'],
    ['16', '0x41Z,42', '0x41Z'],
    ['2', '1000001 102 1000010', '102'],
    ['8', '101\n108', '108'],
  ])('From Charcode rejects malformed base-%s input %s', async (base, input, invalid) => {
    expect(await refusal(input, ['from-charcode', { Base: base }])).toBe(`'${invalid}' is not base-${base}.`);
  });

  it('From Charcode preserves the Unicode code point limits', async () => {
    expect(await text('1F600 10FFFF', 'from-charcode')).toBe('😀\u{10FFFF}');
    expect(await refusal('-1', 'from-charcode')).toMatch(/highest code point/);
    expect(await refusal('-0x41', 'from-charcode')).toMatch(/highest code point/);
    expect(await refusal('110000', 'from-charcode')).toMatch(/highest code point/);
  });

  it('Data URIs carry the payload as Base64', async () => {
    expect(await text('hello', 'to-data-uri')).toContain('base64,aGVsbG8=');
    expect(await text('data:text/plain;base64,aGVsbG8=', 'from-data-uri')).toBe('hello');
  });

  it('From Data URI preserves escaped bytes and decodes them only once', async () => {
    expect(await bytesOut('data:text/plain,%C3%A9', 'from-data-uri', 'to-hex')).toBe('c3 a9');
    const bytes = Array.from({ length: 256 }, (_, i) => i);
    const payload = bytes.map((b) => '%' + b.toString(16).padStart(2, '0')).join('');
    expect(await bytesOut('data:,' + payload, 'from-data-uri')).toBe(String.fromCharCode(...bytes));
    expect(await bytesOut('data:,%00%FF%80+%2520', 'from-data-uri', 'to-hex')).toBe('00 ff 80 2b 25 32 30');
  });

  it('From Data URI keeps literal Unicode separate from escaped bytes', async () => {
    expect(await bytesOut('data:,中%C3%A9', 'from-data-uri', 'to-hex')).toBe('e4 b8 ad c3 a9');
    expect(await text('data:,%FF😀', 'from-data-uri', 'to-hex')).toBe('ff f0 9f 98 80');
  });

  it('From Data URI rejects malformed escapes', async () => {
    for (const payload of ['%', '%0', '%G0', '%0G', '%FF%', '%Fo']) {
      expect(await refusal('data:,' + payload, 'from-data-uri')).toBe('URI malformed');
    }
  });

  it('JSON escaping survives a round trip and really escapes', async () => {
    const source = 'a"b\\c\nd';
    const escaped = await text(source, 'json-escape');
    expect(escaped).not.toBe(source);
    expect(await text(escaped, 'json-unescape')).toBe(source);
  });

  it('Unicode normalisation decomposes and recomposes', async () => {
    expect(await text('é', ['normalise-unicode', { Form: 'NFD' }])).toBe('é');
    expect(await text('é', ['normalise-unicode', { Form: 'NFC' }])).toBe('é');
  });

  it('text encodings round-trip non-ASCII text', async () => {
    expect(await roundTrip('Grüße ✓', 'encode-text', 'decode-text')).toBe('Grüße ✓');
    expect(await roundTrip('Grüße', ['encode-text', { Encoding: 'UTF-16LE' }], ['decode-text', { Encoding: 'UTF-16LE' }])).toBe('Grüße');
  });

  describe.each([
    ['Little-endian', '41 00', '41', '41'],
    ['Little-endian', 'ff fe 41 00', 'ef bb bf 41', '41'],
    ['Little-endian', 'ff fe ff fe 41 00', 'ef bb bf ef bb bf 41', 'ef bb bf 41'],
    ['Big-endian', '00 41', '41', '41'],
    ['Big-endian', 'fe ff 00 41', 'ef bb bf 41', '41'],
    ['Big-endian', 'fe ff fe ff 00 41', 'ef bb bf ef bb bf 41', 'ef bb bf 41'],
  ])('%s UTF-16 input %s', (order, input, kept, removed) => {
    it.each([
      [false, kept],
      [true, removed],
    ])('decodes with BOM removal set to %s', async (remove, expected) => {
      const args = { 'Byte order': order, 'Remove the byte order mark': remove };
      expect(await bytesOut(input, 'from-hex', ['from-utf16le', args], 'to-hex')).toBe(expected);
    });
  });

  it('From UTF-16LE drops a trailing byte and rejects empty decoded text', async () => {
    expect(await bytesOut('ff fe 41 00 42', 'from-hex', 'from-utf16le', 'to-hex')).toBe('41');
    for (const input of ['', '41', 'ff fe']) {
      expect(await refusal(input, 'from-hex', 'from-utf16le')).toBe('No UTF-16 text found.');
    }
  });

  it('Braille and case-insensitive regex do their conversions', async () => {
    const braille = await text('hello', 'to-braille');
    expect(braille).not.toBe('hello');
    expect((await text(braille, 'from-braille')).toLowerCase()).toBe('hello');
    expect((await text('[hH][iI]', 'from-case-insensitive-regex')).toLowerCase()).toBe('hi');
  });

  it('unescaping operations remove the escapes they are named after', async () => {
    expect(await text('\\u0041\\u0042', 'unescape-unicode')).toBe('AB');
    expect(await text('a\\tb\\nc', 'unescape-string')).toBe('a\tb\nc');
    expect(await text('[31mred[0m', 'remove-ansi-escape-codes')).toBe('red');
    expect(await text('hxxp://evil[.]com', 'refang')).toBe('http://evil.com');
  });

  it('Unicode text format adds combining marks', async () => {
    const underlined = await text('ab', ['unicode-text-format', { Underline: true }]);
    expect(underlined).not.toBe('ab');
    expect(underlined.replace(/[̀-ͯ]/g, '')).toBe('ab');
  });
});

describe('line and selection operations cut where they say', () => {
  it('head, tail and take bytes', async () => {
    expect(await text('a\nb\nc', ['head', { Lines: 2 }])).toBe('a\nb');
    expect(await text('a\nb\nc', ['tail', { Lines: 2 }])).toBe('b\nc');
    expect(await text('abcdef', ['take-bytes', { Start: 1, Length: 3 }])).toBe('bcd');
  });

  it('filtering keeps and drops the right lines', async () => {
    expect(await text('a\nb\nc\nab', ['filter-lines', { Pattern: 'b' }])).toBe('b\nab');
    expect(await text('a\nb\nc\nab', ['filter-lines', { Pattern: 'b', Invert: true }])).toBe('a\nc');
    expect(await text('a\nb\nc\nab', ['filter', { Regex: 'b' }])).toBe('b\nab');
    expect(await text('a\nb\na\nc', 'unique')).toBe('a\nb\nc');
  });

  it('regular expressions and counting find every match', async () => {
    const found = await text('a1b22c333', ['regular-expression', { Pattern: '\\d+' }]);
    expect(found).toContain('22');
    expect(found).toContain('333');
    expect(await text('foo boo', ['count-occurrences', { Search: 'o' }])).toContain('4');
  });

  it('HTTP headers are stripped down to the body', async () => {
    expect(await text('HTTP/1.1 200 OK\r\nX-Test: y\r\n\r\nbody text', 'strip-http-headers')).toBe('body text');
  });
});

describe('arithmetic and set operations compute the right numbers', () => {
  it('keeps exact arithmetic for integers beyond the Number range', async () => {
    const huge = '1' + '0'.repeat(400);
    expect(await text(huge, 'sum')).toBe(huge);
    expect(await text(`${huge} 1`, 'sum')).toBe((BigInt(huge) + 1n).toString());
    expect(await text(`${huge} 2`, 'multiply')).toBe((BigInt(huge) * 2n).toString());
    expect(await text(`-${huge} 1`, 'sum')).toBe((-BigInt(huge) + 1n).toString());
    const hugeHex = 'f'.repeat(300);
    expect(await text(`0x${hugeHex} 1`, 'sum')).toBe((BigInt(`0x${hugeHex}`) + 1n).toString());
  });

  it('modular arithmetic', async () => {
    expect(await text('', ['modular-inverse', { 'Value (a)': '3', 'Modulus (m)': '11' }])).toContain('4');
    expect(
      await text('', ['modular-exponentiation', { Base: '4', Exponent: '13', Modulus: '497' }]),
    ).toContain('445');
    const gcd = await text('', ['extended-gcd', { 'Value a': '240', 'Value b': '46' }]);
    expect(gcd).toMatch(/\b2\b/);
    expect(gcd).toMatch(/-9/);
    expect(gcd).toMatch(/47/);
  });

  it('set operations', async () => {
    const sets = '1,2,3\\n\\n2,3,4';
    const input = sets.replace(/\\n/g, '\n');
    const split = (s: string) => s.split(/[,\s]+/).filter(Boolean).sort();
    expect(split(await text(input, 'set-union'))).toEqual(['1', '2', '3', '4']);
    expect(split(await text(input, 'set-intersection'))).toEqual(['2', '3']);
    expect(split(await text(input, 'set-difference'))).toEqual(['1']);
    expect(split(await text(input, 'symmetric-difference'))).toEqual(['1', '4']);
    const product = await text('1,2\n\na,b', 'cartesian-product');
    for (const pair of ['1', '2', 'a', 'b']) expect(product).toContain(pair);
    expect(product.length).toBeGreaterThan('1,2\n\na,b'.length);
  });

  it('IPv6 addresses expand and compress', async () => {
    expect(await text('2001:db8::1', 'expand-ipv6')).toBe('2001:0db8:0000:0000:0000:0000:0000:0001');
    expect(await text('2001:0db8:0000:0000:0000:0000:0000:0001', 'compress-ipv6')).toBe('2001:db8::1');
  });

  it('IPv6 addresses that end in an IPv4 address expand and compress', async () => {
    expect(await text('::ffff:192.168.1.1', 'expand-ipv6')).toBe('0000:0000:0000:0000:0000:ffff:c0a8:0101');
    expect(await text('64:ff9b:0:0:0:0:192.0.2.33', 'compress-ipv6')).toBe('64:ff9b::c000:221');
  });

  it('IPv6 addresses with a malformed IPv4 tail are refused', async () => {
    const malformed = [
      '::ffff:192.168.1.256',
      '::ffff:192.168.0001.1',
      '::ffff:192.168.01.1',
      '::ffff: 192.168.1.1',
      '::ffff:1.2.3',
      '::ffff:1.2.3.4.5',
      '::ffff:1..2.3',
    ];
    for (const bad of malformed) {
      expect(await refusal(bad, 'expand-ipv6')).toMatch(/is not an IPv4 address/);
      expect(await refusal(bad, 'compress-ipv6')).toMatch(/is not an IPv4 address/);
    }
  });

  it('IPv6 addresses where :: would stand for no groups are refused', async () => {
    for (const bad of ['1:2:3:4:5:6::192.0.2.1', '1:2:3:4:5:6:7::8']) {
      expect(await refusal(bad, 'expand-ipv6')).toMatch(/at least one group/);
      expect(await refusal(bad, 'compress-ipv6')).toMatch(/at least one group/);
    }
  });

  it('IPv6 addresses with a stray single colon or ":::" are refused', async () => {
    for (const bad of [':1:2:3:4:5:6:192.0.2.1', '1:::2:3:4:5:192.0.2.1', ':::ffff:192.168.1.1']) {
      expect(await refusal(bad, 'expand-ipv6')).not.toBe('');
      expect(await refusal(bad, 'compress-ipv6')).not.toBe('');
    }
    expect(await text('1::', 'expand-ipv6')).toBe('0001:0000:0000:0000:0000:0000:0000:0000');
    expect(await text('::', 'compress-ipv6')).toBe('::');
  });
});

describe('bitwise operations change exactly the bits they should', () => {
  it('add, NOT and bit rotation', async () => {
    expect(await text('ABC', ['add', { Key: '01' }])).toBe('BCD');
    expect(toHex(await bytesOut(fromHex('41'), 'not'))).toBe('be');
    expect(toHex(await bytesOut(fromHex('41'), 'not', 'not'))).toBe('41');
    expect(toHex(await bytesOut(fromHex('80'), ['bit-rotate', { Amount: 1, Direction: 'Left' }]))).toBe('01');
    expect(toHex(await bytesOut(fromHex('01'), ['bit-rotate', { Amount: 1, Direction: 'Right' }]))).toBe('80');
  });
});

describe('TCP/IP checksum folds every end-around carry', () => {
  it('folds a carry produced by the first fold', async () => {
    expect(await text('ffffffff0001', 'from-hex', 'tcp-ip-checksum')).toBe('fffe');
  });

  it('pads an odd final byte and complements an all-ones sum', async () => {
    expect(await text('010203', 'from-hex', 'tcp-ip-checksum')).toBe('fbfd');
    expect(await text('ffff', 'from-hex', 'tcp-ip-checksum')).toBe('0000');
  });

  it('keeps folding sums above 2^31 without signed truncation', async () => {
    expect(await text('ff'.repeat(130563), 'from-hex', 'tcp-ip-checksum')).toBe('00ff');
  });
});

describe('compression follows the zlib and deflate formats', () => {
  it('inflates known streams', async () => {
    expect(renderText(await bytesOut(fromHex('789ccb48cdc9c90700062c0215'), 'zlib-inflate'))).toBe('hello');
    expect(renderText(await bytesOut(fromHex('cb48cdc9c90700'), 'raw-inflate'))).toBe('hello');
  });

  it('deflates into something smaller that inflates back', async () => {
    const source = 'abcabcabcabcabcabcabcabcabcabcabcabcabcabc';
    const zlib = await bytesOut(source, 'zlib-deflate');
    expect(zlib.length).toBeLessThan(source.length);
    expect(toHex(zlib).startsWith('78')).toBe(true);
    expect(await bytesOut(zlib, 'zlib-inflate')).toBe(source);
    const raw = await bytesOut(source, 'raw-deflate');
    expect(raw.length).toBeLessThan(source.length);
    expect(await bytesOut(raw, 'raw-inflate')).toBe(source);
  });
});

describe('ciphers and MACs match their standard vectors', () => {
  it('HMAC-SHA-256, RFC 4231 test case 2', async () => {
    expect(await text('what do ya want for nothing?', ['hmac', { Key: 'Jefe', Hash: 'SHA-256' }])).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
  });

  it('AES-CBC, NIST SP 800-38A F.2.1 first block, and back', async () => {
    const key = '2b7e151628aed2a6abf7158809cf4f3c';
    const iv = '000102030405060708090a0b0c0d0e0f';
    const plain = fromHex('6bc1bee22e409f96e93d7e117393172a');
    const cipher = await bytesOut(plain, ['aes-encrypt', { Key: key, IV: iv, Mode: 'AES-CBC' }]);
    expect(cipher.startsWith('7649abac8119b246cee98e9b12e9197d')).toBe(true);
    const decrypted = await bytesOut(cipher, ['aes-decrypt', { Key: key, IV: iv, Mode: 'AES-CBC' }]);
    expect(toHex(decrypted)).toBe('6bc1bee22e409f96e93d7e117393172a');
  });

  it('AES-GCM round-trips and refuses without a key', async () => {
    const key = '000102030405060708090a0b0c0d0e0f';
    const iv = '000102030405060708090a0b';
    const cipher = await bytesOut('attack at dawn', ['aes-encrypt', { Key: key, IV: iv }]);
    expect(await bytesOut(cipher, ['aes-decrypt', { Key: key, IV: iv }])).toBe('attack at dawn');
    expect(await refusal('attack at dawn', 'aes-encrypt')).not.toBe('');
  });

  it('TEA round-trips in CBC mode', async () => {
    const args = { Key: '00112233445566778899aabbccddeeff', IV: '0102030405060708' };
    const cipher = await bytesOut('sixteen byte msg and more', ['tea-encrypt', args]);
    expect(cipher).not.toContain('sixteen');
    expect(
      await bytesOut(cipher, ['tea-decrypt', { ...args, Input: 'Hex', Output: 'Raw' }]),
    ).toBe('sixteen byte msg and more');
  });

  it('Vigenère, the classic LEMON example', async () => {
    expect(await text('ATTACKATDAWN', ['vigenere-encode', { Key: 'LEMON' }])).toBe('LXFOPVEFRNHR');
    expect(await text('LXFOPVEFRNHR', ['vigenere-decode', { Key: 'LEMON' }])).toBe('ATTACKATDAWN');
  });

  it('Compare hash tells a match from a mismatch', async () => {
    const digest = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
    const match = await text('hello', ['compare-hash', { 'Expected digest': digest, Hash: 'SHA-256' }]);
    const miss = await text('hellO', ['compare-hash', { 'Expected digest': digest, Hash: 'SHA-256' }]);
    expect(match).not.toBe(miss);
    expect(match.toLowerCase()).toMatch(/match/);
  });
});

describe('Re-wrap inverts structured formats with the right settings', () => {
  async function viaRewrap(input: string, forward: Entry): Promise<string> {
    const first = step(forward, 0);
    const mid = await bytesOut(input, forward);
    const all = (await import('../../src/engine/operations/index')).OPERATIONS;
    const plan = rewrap([first], all, () => 'inverse');
    if (!plan.ok) throw new Error(plan.blockers.map((b) => b.reason).join('; '));
    const result = await bake(mid, { id: 'r', name: 'r', steps: plan.steps });
    if (result.error) throw new Error(result.error.message);
    return result.output;
  }

  it('Bech32 comes back as the original bytes, not as hex', async () => {
    expect(await viaRewrap('hello', 'to-bech32')).toBe('hello');
  });

  it('Protobuf decodes and re-encodes the same wire bytes', async () => {
    const wire = fromHex('089601');
    const json = await bytesOut(wire, ['protobuf-decode', { Indent: 0 }]);
    expect(toHex(await bytesOut(json, 'protobuf-encode'))).toBe('089601');
  });
});

describe('generators and timing report sensible values', () => {
  it('keys and IVs are fresh hex of the requested size', async () => {
    const key = await text('', ['generate-key', { Bits: '256' }]);
    expect(key).toMatch(/^[0-9a-f]{64}$/i);
    expect(await text('', ['generate-key', { Bits: '256' }])).not.toBe(key);
    const iv = await text('', ['generate-iv', { Bytes: 16 }]);
    expect(iv).toMatch(/^[0-9a-f]{32}$/i);
  });

  it('now reports the current time', async () => {
    const seconds = Number((await text('', ['now', { Format: 'Unix seconds' }])).trim());
    expect(Math.abs(seconds - Date.now() / 1000)).toBeLessThan(300);
  });

  it('sleep waits and passes its input through untouched', async () => {
    const started = Date.now();
    expect(await text('unchanged', ['sleep', { 'Time (ms)': 60 }])).toBe('unchanged');
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  });

  it('Numberwang says something', async () => {
    expect((await text('42', 'numberwang')).trim().length).toBeGreaterThan(0);
  });
});

describe('operations that work on text read UTF-8 input as text', () => {
  it('URL encoding percent-encodes the UTF-8 bytes, and raw bytes as they are', async () => {
    expect(await text('café au lait', 'url-encode')).toBe('caf%C3%A9%20au%20lait');
    expect(await bytesOut(fromHex('e9'), 'url-encode')).toBe('%E9');
    expect(await text("a.b-c_d~e!f'(g)*", 'url-encode')).toBe("a.b-c_d~e!f'(g)*");
    expect(await text('a.b', ['url-encode', { 'Encode all special chars': true }])).toBe('a%2Eb');
    expect(await text('café', 'url-encode', 'url-decode')).toBe('café');
  });

  it('case conversion handles letters beyond ASCII', async () => {
    expect(await text('café grüße', 'to-upper-case')).toBe('CAFÉ GRÜSSE');
    expect(await text('ÉTÉ Ω', 'to-lower-case')).toBe('été ω');
    expect(await text('Éa', 'swap-case')).toBe('éA');
  });

  it('reversing by character keeps multi-byte characters whole', async () => {
    expect(await text('añb Ω', 'reverse')).toBe('Ω bña');
  });

  it('escapes and entities use code points, not UTF-8 bytes', async () => {
    expect((await text('é', 'escape-unicode')).toLowerCase()).toContain('\\u00e9');
    expect(await text('é', 'to-html-entity-all')).toBe('&#233;');
    expect((await text('é', 'escape-string')).toLowerCase()).toContain('\\xe9');
    expect(await text('\\u00e9', 'unescape-unicode')).toBe('é');
    expect(toHex(await bytesOut('\\u00e9', 'unescape-unicode'))).toBe('c3a9');
    expect(toHex(await bytesOut('&#233;&amp;', 'from-html-entity'))).toBe('c3a926');
    const escaped = await text('é', ['json-escape', { 'Escape non-ASCII': true }]);
    expect(escaped.toLowerCase()).toContain('\\u00e9');
    expect(await text(escaped, 'json-unescape')).toBe('é');
  });

  it('punycode, html entities, unicode formatting and charcode preserve UTF-8 code points', async () => {
    // From Punycode emits UTF-8 bytes so downstream operations and round-trips stay intact.
    expect(await text('xn--gba5c', 'from-punycode')).toBe('Ã©');
    expect(await text('xn--gba5c', 'from-punycode', 'to-hex')).toBe('c3 83 c2 a9');
    expect(await text('xn--gba5c', 'from-punycode', 'to-punycode')).toBe('xn--gba9i');
    expect(await text('xn--gba9i', 'from-punycode', 'to-punycode')).toBe('xn--gba9i');
    expect(await text('xn--mnchen-3ya.de', 'from-punycode', 'to-hex')).toBe(
      '6d c3 bc 6e 63 68 65 6e 2e 64 65',
    );
    expect(await text('xn--e28h.example', 'from-punycode', 'to-hex')).toBe(
      'f0 9f 98 80 2e 65 78 61 6d 70 6c 65',
    );
    expect(await text('xn--e28h.example', 'from-punycode', 'to-punycode')).toBe('xn--e28h.example');

    // To HTML Entity encodes Unicode code points when converting all characters.
    expect(
      await text('&#233;', 'from-html-entity', [
        'to-html-entity',
        { 'Convert all characters': true, Format: 'Numeric' },
      ]),
    ).toBe('&#233;');
    expect(
      await text('café 😀', ['to-html-entity', { 'Convert all characters': true, Format: 'Hex' }]),
    ).toBe('&#x63;&#x61;&#x66;&#xe9;&#x20;&#x1f600;');
    expect(toHex(await bytesOut(fromHex('41ff0080'), 'to-html-entity'))).toBe('41ff0080');

    // Unicode Text Format attaches combining marks to whole characters, including non-BMP.
    const formatted = 'c\u0332a\u0332f\u0332é\u0332 \u0332😀\u0332';
    expect(await text('café 😀', ['unicode-text-format', { Underline: true }])).toBe(formatted);
    expect(await text('café 😀', ['unicode-text-format', { Underline: true }], 'to-hex')).toBe(
      await text(formatted, 'to-hex'),
    );

    // To/From Charcode use Unicode code points for UTF-8 and fall back to raw bytes for invalid UTF-8.
    expect(await text('é 😀', 'to-charcode')).toBe('e9 20 1f600');
    expect(await text('é 😀', 'to-charcode', 'from-charcode')).toBe('é 😀');
    expect(await text('c3 a9', 'from-charcode')).toBe('Ã©');
    expect(await text('c3 a9', 'from-charcode', 'to-hex')).toBe('c3 83 c2 a9');
    expect(await text('e9 20 1f600', 'from-charcode', 'to-hex')).toBe('c3 a9 20 f0 9f 98 80');
    expect(await bytesOut(fromHex('41ff0080'), 'to-charcode')).toBe('41 ff 0 80');

    // Leading U+FEFF (BOM) is preserved by code-point and entity encoders.
    expect(await text('\ufeffa', 'to-charcode')).toBe('feff 61');
    expect(await text('feff 61', 'from-charcode', 'to-charcode')).toBe('feff 61');
    expect(
      await text('\ufeffa', ['to-html-entity', { 'Convert all characters': true, Format: 'Hex' }]),
    ).toBe('&#xfeff;&#x61;');
  });

  it('diacritics and smart characters are handled without mangling letters', async () => {
    expect(await text('Café naïve', 'remove-diacritics')).toBe('Cafe naive');
    const smart = await text('Café “quoted”', 'escape-smart-characters');
    expect(smart).toContain('Café');
    expect(smart).toContain('"quoted"');
  });

  it('alphabet encoders leave what they cannot map intact', async () => {
    expect(await text('Grüße', 'to-morse')).toBe('--. .-. ... ... .');
    expect(await text('aé', 'to-braille')).toBe('⠁é');
    expect(await text('aé', 'to-nato')).toContain('é');
  });

  it('rotation, transposition and keyword ciphers round-trip non-ASCII text', async () => {
    expect(await text('Café Ωμέγα', 'rot8000', 'rot8000')).toBe('Café Ωμέγα');
    expect(await text('Grüße Ωμέγα', 'rail-fence-encode', 'rail-fence-decode')).toBe('Grüße Ωμέγα');
    expect(await text('pässwörd', 'citrix-ctx1-encode', 'citrix-ctx1-decode')).toBe('pässwörd');
    expect(await text('Grüße Ωμέγα', 'lzstring-compress', 'lzstring-decompress')).toBe('Grüße Ωμέγα');
    expect(await text('Café Grüße', 'rake')).toContain('café');
  });

  it('NT hashes are computed over the password as text', async () => {
    expect(await text('password', 'nt-hash')).toBe('8846f7eaee8fb117ad06bdd830b7586c');
    const op = getOperation('nt-hash');
    expect(op).toBeDefined();
    expect(await text('pässwörd', 'nt-hash')).toBe(await op!.run('pässwörd', op!.args));
  });

  it('searching and filtering match what was typed, not its UTF-8 bytes', async () => {
    expect(await text('درود بر تو', ['find-replace', { Find: 'درود', Replace: 'سلام' }])).toBe(
      'سلام بر تو',
    );
    expect(
      await text('درود بر تو', ['find-replace', { Find: 'درود', Replace: 'سلام', Type: 'Simple string' }]),
    ).toBe('سلام بر تو');
    expect(await text('درود\nروز خوش\nبدرود', ['filter-lines', { Pattern: '^درود$' }])).toBe('درود');
    expect(await text('روز خوش، روز', ['count-occurrences', { Search: 'روز' }])).toBe('2');
    expect(await text('خط اول درود\nخط دوم', ['regular-expression', { Pattern: 'درود' }])).toBe(
      'درود',
    );
    const ranked = await text('روز خوش\nدرود\nبدرود', ['fuzzy-match', { Search: 'درود' }]);
    expect(ranked.split('\n')[0]).toContain('درود');
  });

  it('wrapping and edit distance count characters, not bytes', async () => {
    const wrapped = await text('درود، جهان زیباست', ['wrap-lines', { Width: 8 }]);
    expect(wrapped.split('\n').every((line) => [...line].length <= 8)).toBe(true);
    expect(wrapped.replace(/\n/g, '')).toBe('درود، جهان زیباست');
    expect(await text('café\ncafe', 'levenshtein-distance')).toBe('1');
  });

  it('Wrap lines takes a whole number of Unicode code points per line', async () => {
    expect(await text('1234567😀x', ['wrap-lines', { Width: 8 }])).toBe('1234567😀\nx');
    expect(await refusal('1234567😀x', ['wrap-lines', { Width: 8.5 }])).toMatch(/whole number/);
  });

  it('Remove line numbers keeps blank lines and indentation', async () => {
    const input = 'first\n\n  second\n\tthird\n';
    expect(await roundTrip(input, 'add-line-numbers', 'remove-line-numbers')).toBe(input);
    expect(await text('1\u00a0  café', 'remove-line-numbers')).toBe('  café');
  });

  it('numbers mixed line breaks without changing them or counting CRLF twice', async () => {
    const input = 'a\r\nb\rc\nd\u2028e\u2029';
    const numbered = '09: a\r\n10: b\r11: c\n12: d\u202813: e\u202914: ';
    const options = { 'Start at': 9, 'Pad with zeros': true, Separator: ': ' };
    expect(await text(input, ['add-line-numbers', options])).toBe(numbered);
    expect(await text(numbered, 'remove-line-numbers')).toBe(input);
  });

  it('checks the output limit before inserting repeated prefixes', async () => {
    const options = { Separator: ' '.repeat(4096) };
    expect(await refusal('\n'.repeat(4096), ['add-line-numbers', options])).toMatch(/processing limit/);
  });

  it('keeps the UTF-8 BOM ahead of the first line number', async () => {
    const bom = fromHex('efbbbf');
    const input = bom + '2026 report';
    const numbered = await bytesOut(input, 'add-line-numbers');
    expect(numbered).toBe(bom + '1 2026 report');
    expect(await bytesOut(numbered, 'remove-line-numbers')).toBe(input);
  });

  it('round-trips non-UTF-8 bytes across numbered lines', async () => {
    const input = fromHex('ff00800d3230323620fe');
    expect(await bytesOut(input, 'add-line-numbers', 'remove-line-numbers')).toBe(input);
  });

  it.each(['abc', '1 abc'])('Remove line numbers preserves the UTF-8 BOM before "%s"', async (line) => {
    const bom = fromHex('efbbbf');
    expect(await bytesOut(bom + line, 'remove-line-numbers')).toBe(bom + 'abc');
  });

  it.each([
    ['LF', '\n'], ['CRLF', '\r\n'], ['CR', '\r'],
    ['U+2028', '\u2028'], ['U+2029', '\u2029'],
  ])('line numbering preserves %s breaks and numeric content', async (_, eol) => {
    const input = ['alpha', '2026 report', '', '  42. item', ''].join(eol);
    expect(await roundTrip(input, 'add-line-numbers', 'remove-line-numbers')).toBe(input);

    const numbered = [' 1: a', '2.', '3) b', '', '42', '4 c'].join(eol);
    expect(await text(numbered, 'remove-line-numbers')).toBe(['a', '', 'b', '', '42', 'c'].join(eol));
  });

  it('identifier conventions keep letters beyond ASCII', async () => {
    expect(await text('café au lait', 'to-kebab-case')).toBe('café-au-lait');
    expect(await text('café au lait', 'to-snake-case')).toBe('café_au_lait');
    expect(await text('café au lait', 'to-camel-case')).toBe('caféAuLait');
    expect(await text('ÉtéChaud', 'to-kebab-case')).toBe('été-chaud');
    expect(await text('درود بر تو', 'to-snake-case')).toBe('درود_بر_تو');
    expect(await text('می\u200cخواهم بروم', 'to-kebab-case')).toBe('می\u200cخواهم-بروم');
    expect(
      await text('const caféAuLait = 1', ['to-snake-case', { 'Attempt to be context aware': true }]),
    ).toBe('const café_au_lait = 1');
  });

  it('text operations hand back bytes that are not UTF-8 exactly as they came', async () => {
    const find = ['find-replace', { Find: 'A', Replace: 'B', Type: 'Simple string' }] as Entry;
    expect(toHex(await bytesOut(fromHex('41ff008041e9'), find))).toBe('42ff008042e9');
    expect(toHex(await bytesOut(fromHex('41ff0080'), 'reverse'))).toBe('8000ff41');
    expect(toHex(await bytesOut(fromHex('41ff0a42'), ['filter-lines', { Pattern: 'A' }]))).toBe('41ff');
    expect(toHex(await bytesOut('1 ' + fromHex('ff0080'), 'remove-line-numbers'))).toBe('ff0080');
  });

  it('whitespace edits keep characters whose UTF-8 form ends in the byte A0', async () => {
    const cases: [Entry, string, string][] = [
      ['remove-whitespace', 'Россия voilà 😠', 'Россияvoilà😠'],
      ['trim-lines', ' voilà \nР\n😠', 'voilà\nР\n😠'],
      ['strip-html', '<p>voilà</p>', 'voilà'],
      ['strip-comments', 'voilà', 'voilà'],
      [['strip-comments', { Style: 'Shell / Python' }], 'voilà#1 # note', 'voilà#1'],
      ['xml-minify', '<a/> voilà', '<a/> voilà'],
      ['to-table', 'a,b\nvoilà,1', 'a      b\n-----  -\nvoilà  1'],
    ];
    for (const [entry, input, expected] of cases) {
      expect(await bytesOut(encodeInput(input, 'UTF-8'), entry, 'to-hex'), JSON.stringify(entry)).toBe(
        await bytesOut(encodeInput(expected, 'UTF-8'), 'to-hex'),
      );
    }
    expect(await text('0KDQvtGB0YHQuNGP', 'from-base64', 'remove-whitespace')).toBe('Россия');
  });

  it('whitespace edits still take out a real non-breaking space', async () => {
    const cases: [Entry, string, string][] = [
      ['remove-whitespace', 'à\u00a0b', 'c3 a0 62'],
      ['trim-lines', '\u00a0à\u00a0', 'c3 a0'],
      ['strip-html', '<p>\u00a0à\u00a0</p>', 'c3 a0'],
      ['strip-comments', 'à\u00a0', 'c3 a0'],
      ['xml-minify', '<a/>à\u00a0', '3c 61 2f 3e c3 a0'],
      ['to-table', '\u00a0à\u00a0', 'c3 a0'],
    ];
    for (const [entry, input, hex] of cases) {
      expect(await bytesOut(encodeInput(input, 'UTF-8'), entry, 'to-hex'), JSON.stringify(entry)).toBe(hex);
    }
  });

  it('whitespace edits leave a byte order mark and bytes that are not UTF-8 alone', async () => {
    for (const id of ['remove-whitespace', 'trim-lines', 'strip-html', 'strip-comments', 'xml-minify', 'to-table']) {
      expect(toHex(await bytesOut(fromHex('efbbbfc3a0'), id)), id).toBe('efbbbfc3a0');
      expect(toHex(await bytesOut(fromHex('41ff008041e9'), id)), id).toBe('41ff008041e9');
    }
  });

  it('no text operation turns non-ASCII input into invalid UTF-8', async () => {
    const sample = encodeInput('Café Grüße ÉTÉ naïve Ωμέγα', 'UTF-8');
    const broken: string[] = [];
    for (const id of TEXT_OPERATION_IDS) {
      const result = await bake(sample, recipe([id]));
      if (result.error) continue;
      if (tryDecodeUtf8(Uint8Array.from(result.output, (c) => c.charCodeAt(0))) === null) broken.push(id);
    }
    expect(broken).toEqual([]);
  });
});

describe('file-format parsers read real structures', () => {
  const elf = fromHex(
    '7f454c46 02 01 01 00 0000000000000000' +
      '0200 3e00 01000000 0010400000000000 4000000000000000 0000000000000000' +
      '00000000 4000 3800 0000 4000 0000 0000',
  );

  const elfHeader = (is64: boolean, little: boolean, entry: bigint): string => {
    const bytes = new Uint8Array(is64 ? 64 : 52);
    bytes.set([0x7f, 0x45, 0x4c, 0x46, is64 ? 2 : 1, little ? 1 : 2, 1], 0);
    const view = new DataView(bytes.buffer);
    view.setUint16(16, 2, little);
    view.setUint16(18, 0x3e, little);
    if (is64) view.setBigUint64(24, entry, little);
    else view.setUint32(24, Number(entry), little);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  };

  const dosHeader = Array.from({ length: 0x40 }, (_, i) =>
    i === 0 ? '4d' : i === 1 ? '5a' : i === 0x3c ? '40' : '00',
  ).join('');
  const pe = fromHex(`${dosHeader}50450000 6486 0000 00000000 00000000 00000000 0000 2200`);

  const tiff = '49492a00 08000000 0100 0f01 0200 05000000 1a000000 00000000 5465737400';
  const app1Payload = `457869660000${tiff}`.replace(/\s+/g, '');
  const app1 = `ffe1${(app1Payload.length / 2 + 2).toString(16).padStart(4, '0')}${app1Payload}`;

  const crl = [
    '-----BEGIN X509 CRL-----',
    'MIIBdTBfAgEBMA0GCSqGSIb3DQEBCwUAMBwxGjAYBgNVBAMMEURlY29kZUJveCBU',
    'ZXN0IENBFw0yNjA5MTYyMzQxMTFaFw0yNjEwMTYyMzQxMTFaoA8wDTALBgNVHRQE',
    'BAICEAAwDQYJKoZIhvcNAQELBQADggEBAKo5a6dF6Es++TXSMaRY0Bv4S9aUTNWk',
    'XVSZg0Dvt01s65FBRCPGdM9OF47LvXumiNEZ4gEGdQLUvr+Uk92ufW4NO4BNepc9',
    'yznLAAMQM34JErc27i1PhLGC3VeQjnZGhSzt/idyD9VOXVMRRRX80bqRyHKPzl8T',
    'HEPatgolE7I7OxyTIf4tup9l5mjD22g+UQae8JFCaJmsGKef5PHNB4UROf9s50oz',
    'BlZ4ZQ7rGOrJjvy16K/8/+3O5MNjpn/SoMZgZ/384S+q4JL3C4e6lzU60UcWSgEA',
    'V1j+dCnWFp3PrQZIbcSvprQusS9tHDUTVW7Yl9cdVT8fib/+xAToauk=',
    '-----END X509 CRL-----',
  ].join('\n');

  it('ELF headers', async () => {
    const report = renderText(await bytesOut(elf, 'parse-elf'));
    for (const fact of ['64-bit', 'little', 'executable', 'x86-64', '0x401000']) {
      expect(report).toContain(fact);
    }
  });

  it('Parse ELF header keeps the full 64-bit entry point in both byte orders', async () => {
    for (const little of [true, false]) {
      for (const entry of [0x140001234n, 0x20000000000001n]) {
        const report = renderText(
          await bytesOut(fromHex(elfHeader(true, little, entry)), 'parse-elf'),
        );
        expect(report).toContain(`Entry point:  0x${entry.toString(16)}`);
      }
    }
  });

  it('Parse ELF header keeps the 32-bit entry point unchanged', async () => {
    for (const little of [true, false]) {
      const report = renderText(
        await bytesOut(fromHex(elfHeader(false, little, 0x08048000n)), 'parse-elf'),
      );
      expect(report).toContain('Class:        32-bit');
      expect(report).toContain(`Endianness:   ${little ? 'little' : 'big'}`);
      expect(report).toContain('Entry point:  0x8048000');
    }
  });

  it('Parse ELF header refuses a truncated entry point field', async () => {
    for (const is64 of [true, false]) {
      const truncated = elfHeader(is64, true, is64 ? 0x140001234n : 0x08048000n).slice(
        0,
        (is64 ? 31 : 27) * 2,
      );
      const result = await bake(fromHex(truncated), recipe(['parse-elf']));
      expect(result.error?.message).toMatch(/Truncated ELF header.*entry point/i);
    }
  });

  it('PE headers', async () => {
    const report = renderText(await bytesOut(pe, 'parse-pe'));
    expect(report).toContain('x86-64');
    expect(report).toContain('executable');
  });

  it('EXIF tags in a JPEG', async () => {
    const report = renderText(await bytesOut(fromHex(`ffd8${app1}ffd9`), 'extract-exif'));
    expect(report).toContain('Make');
    expect(report).toContain('Test');
  });

  it('Strip EXIF keeps every other byte, including the end marker', async () => {
    expect(toHex(await bytesOut(fromHex(`ffd8${app1}ffd9`), 'strip-exif'))).toBe('ffd8ffd9');

    const kept = 'ffdb0004aabb';
    const scan = 'ffda00040102112233ffd9';
    const photo = fromHex(`ffd8${kept}${app1}${scan}`);
    expect(toHex(await bytesOut(photo, 'strip-exif'))).toBe(`ffd8${kept}${scan}`);

    const padded = fromHex(`ffd8ffff${app1}${scan}`);
    const stripped = await bytesOut(padded, 'strip-exif');
    expect(stripped).not.toContain('Exif');
    expect(toHex(stripped).endsWith(scan)).toBe(true);
  });

  it('X.509 CRLs generated by OpenSSL', async () => {
    const report = renderText(await bytesOut(crl, 'parse-x509-crl'));
    expect(report).toContain('CN=DecodeBox Test CA');
    expect(report).toContain('sha256WithRSAEncryption');
    expect(report).toContain('2026-09-16T23:41:11Z');
    expect(report).toContain('2026-10-16T23:41:11Z');
  });
});

describe('edge cases the property tests turned up', () => {
  it('Base45 keeps a leading or trailing space, which is one of its digits', async () => {
    expect(await bytesOut(fromHex('1401'), 'to-base45')).toBe(' N2');
    expect(toHex(await bytesOut(' N2', 'from-base45'))).toBe('1401');
    expect(await text('BB8\n', 'from-base45')).toBe('AB');
  });

  it('Base45 refuses a two-digit group above one byte instead of wrapping it', async () => {
    expect(toHex(await bytesOut('U5', 'from-base45'))).toBe('ff');
    expect(await refusal('ZZ', 'from-base45')).toMatch(/out of range/);
    expect(await refusal('BB8::', 'from-base45')).toMatch(/out of range/);
  });

  it('Base85 refuses a group above 32 bits instead of wrapping it', async () => {
    expect(toHex(await bytesOut('s8W-!', 'from-base85'))).toBe('ffffffff');
    expect(await refusal('s8W-"', 'from-base85')).toMatch(/out of range/);
    expect(await refusal('uuuuu', 'from-base85')).toMatch(/out of range/);
    expect(await refusal('uuu', 'from-base85')).toMatch(/out of range/);
    expect(await refusal('%%%%%', ['from-base85', { Alphabet: 'Z85' }])).toMatch(/out of range/);
  });

  it('Punycode refuses punctuation where a digit should be', async () => {
    expect(await text('xn--mnchen-3YA', 'from-punycode')).toBe('münchen');
    expect(await refusal('xn--mnchen-3y!', 'from-punycode')).toMatch(/non-basic digit/);
    expect(await refusal('xn--a:b', 'from-punycode')).toMatch(/non-basic digit/);
    expect(await refusal('xn--[]', 'from-punycode')).toMatch(/non-basic digit/);
  });

  it('Base58 turns each leading 1 into one zero byte, and nothing into nothing', async () => {
    expect(await bytesOut('', 'from-base58')).toBe('');
    expect(toHex(await bytesOut('1', 'from-base58'))).toBe('00');
    expect(toHex(await bytesOut('11', 'from-base58'))).toBe('0000');
    expect(toHex(await bytesOut('112', 'from-base58'))).toBe('000001');
  });

  it('Base62 keeps leading zero bytes, one zero digit each', async () => {
    expect(await bytesOut(fromHex('000041'), 'to-base62')).toBe('0013');
    expect(toHex(await bytesOut('0013', 'from-base62'))).toBe('000041');
    expect(toHex(await bytesOut('00', 'from-base62'))).toBe('0000');
  });

  it('URL decoding gives exactly the bytes the escapes name', async () => {
    expect(toHex(await bytesOut('%C3%A9', 'url-decode'))).toBe('c3a9');
    expect(toHex(await bytesOut('%FF%00%41', 'url-decode'))).toBe('ff0041');
    expect(await text('a+b%20c%E2%82%AC', 'url-decode')).toBe('a b c€');
    expect(await refusal('100%', 'url-decode')).toMatch(/percent-escape/);
    expect(await refusal('%zz', 'url-decode')).toMatch(/percent-escape/);
  });

  it('Unicode escapes write characters beyond U+FFFF in a form that reads back', async () => {
    expect(await text('😀', 'escape-unicode')).toBe('\\ud83d\\ude00');
    expect(await text('😀', ['escape-unicode', { Prefix: '%u' }])).toBe('%ud83d%ude00');
    expect(await text('😀', ['escape-unicode', { Prefix: 'U+' }])).toBe('U+1f600');
    expect(await text('😀', ['escape-unicode', { Prefix: '&#x' }])).toBe('&#x1f600;');
    for (const prefix of ['\\u', '%u', 'U+']) {
      expect(await text('a😀é', ['escape-unicode', { Prefix: prefix }], 'unescape-unicode')).toBe('a😀é');
    }
  });

  it('a case-insensitive regex covers letters beyond ASCII too', async () => {
    expect(await text('café', 'to-case-insensitive-regex')).toBe('[cC][aA][fF][éÉ]');
    expect(await text('[cC][aA][fF][éÉ]', 'from-case-insensitive-regex')).toBe('café');
    expect(await text('Straße', 'to-case-insensitive-regex')).toBe('[sS][tT][rR][aA]ß[eE]');
  });
});
