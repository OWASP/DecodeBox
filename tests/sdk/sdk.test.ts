import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { renderText } from '../../src/engine/core/bytes';
import sdk from '../../src/sdk/index';
import { browserProvider } from '../../src/engine/runtime/browser';
import { argon2 } from '../../src/engine/operations/argon2';

describe('getInverse', () => {
  it('constructs an inverse ROT13 step with transformed arguments', () => {
    const result = sdk.getInverse({
      opId: 'rot13',
      args: { Amount: 5 },
    });

    expect(result.status).toBe('available');
    if (result.status !== 'available') return;

    expect(result.step.opId).toBe('rot13');
    expect(result.step.args?.Amount).toBe(21);
  });

  it('reports Bech32 decoding as requiring context', () => {
    const result = sdk.getInverse({ opId: 'from-bech32' });

    expect(result).toMatchObject({
      status: 'requires-context',
      inverseOpId: 'to-bech32',
      missingContext: ['Human-readable part'],
    });

    if (result.status === 'requires-context') {
      expect('step' in result).toBe(false);
    }
  });

  it('reports lossy operations', () => {
    const result = sdk.getInverse({ opId: 'remove-whitespace' });

    expect(result.status).toBe('lossy');
    if (result.status === 'lossy') {
      expect(result.reason).toMatch(/whitespace/i);
    }
  });

  it('distinguishes unsupported operations from lossy operations', () => {
    const result = sdk.getInverse({ opId: 'rot-n' });

    expect(result.status).toBe('unsupported');
  });

  it('throws UNKNOWN_OPERATION for an unknown operation ID', () => {
    expect(() => sdk.getInverse({ opId: 'not-a-real-operation' })).toThrowError(
      expect.objectContaining({ code: 'UNKNOWN_OPERATION' }),
    );
  });

  it('throws INVALID_INPUT for invalid arguments', () => {
    expect(() =>
      sdk.getInverse({
        opId: 'rot13',
        args: { Amount: Infinity },
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
  });
});

describe('public SDK v1', () => {
  it('exposes apiVersion, engineVersion, and buildId metadata', () => {
    expect(sdk.apiVersion).toBe('1.0.0');
    expect(sdk.engineVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(typeof sdk.buildId).toBe('string');
    expect(sdk.buildId.length).toBeGreaterThan(0);
  });
  it('accepts cross-realm Uint8Array inputs', async () => {
    const foreignBytes = runInNewContext(
      'new Uint8Array([65, 66, 67])',
    );

    await expect(sdk.detect(foreignBytes)).resolves.toBeDefined();
  });

  it('accepts cross-realm ArrayBuffer inputs', async () => {
    const foreignBuffer = runInNewContext(
      'new Uint8Array([65, 66, 67]).buffer',
    );

    await expect(sdk.detect(foreignBuffer)).resolves.toBeDefined();
  });

  it('rejects cross-realm Int16Array inputs', async () => {
    const foreignBytes = runInNewContext(
      'new Int16Array([65, 66, 67])',
    );

    await expect(sdk.detect(foreignBytes)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('rejects cross-realm DataView inputs', async () => {
    const foreignView = runInNewContext(
      'new DataView(new ArrayBuffer(3))',
    );

    await expect(sdk.detect(foreignView)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('preserves byte boundaries of cross-realm Uint8Array views', async () => {
    const foreignBytes = runInNewContext(`
      const buffer = new Uint8Array([10, 20, 65, 66, 67, 30, 40]);
      buffer.subarray(2, 5);
    `);

    const result = await sdk.bake(foreignBytes, []);

    expect(result.error).toBeUndefined();
    expect(result.output).toBe('ABC');
  });

  it('rejects null and spoofed Uint8Array inputs', async () => {
    await expect(sdk.detect(null as never)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });

    const fakeBytes = {
      [Symbol.toStringTag]: 'Uint8Array',
      byteLength: 3,
    };

    await expect(sdk.detect(fakeBytes as never)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });
  it('returns detached definitions and accepts engine recipes returned by detection', async () => {
    const op = sdk.getOperation('to-base64')!;
    op.aliases.length = 0;
    expect(sdk.getOperation(op.id)!.aliases.length).toBeGreaterThan(0);
    const input = 'SGVsbG8gRGVjb2RlQm94IQ==';
    const candidates = await sdk.detect(input);
    const steps = candidates.find((c) => c.steps.some((s) => s.opId === 'from-base64'))!.steps;
    expect((await sdk.bake(input, { steps })).output).toBe('Hello DecodeBox!');
  });
  it('rejects invalid settings before executing a step', async () => {
    await expect(sdk.executeOperation('gzip', 'x', { extra: true })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(sdk.autoDecode('x', { budgetMs: Infinity })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(sdk.inspect('x', { analyse: { maxNodes: -1 } })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(sdk.bake('x', new Array(129).fill({ opId: 'comment' }))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect((await sdk.bake('x', [{ opId: 'reverse' }, { opId: 'gunzip' }])).error?.stepIndex).toBe(
      1,
    );
  });
  describe.each(['json-minify', 'json-beautify', 'sort-json-keys'])('%s UTF-8 recipes', (opId) => {
    const steps = [{ opId }, { opId: 'to-hex' }];

    it('keeps mixed UTF-8 text, Unicode escapes and exact numeric IDs together', async () => {
      const input = String.raw`{"name":"café","currency":"\u20ac","id":9223372036854775807}`;
      const result = await sdk.bake(new TextEncoder().encode(input), [{ opId }]);
      expect(result.error).toBeUndefined();
      const text = renderText(result.output);
      expect(text).toContain('"café"');
      expect(text).toContain('"€"');
      expect(text).toMatch(/"id":\s*9223372036854775807\s*[,}]/);
    });

    it('returns reusable Unicode text for SDK strings, with the UTF-8 byte length', async () => {
      const input = '{"name":"café","city":"تهران","currency":"\\u20ac","literal":"Ã©"}';
      const text = await sdk.executeOperation(opId, input);
      expect(JSON.parse(text)).toEqual(JSON.parse(input));
      expect(await sdk.executeOperation(opId, text)).toBe(text);
      const result = await sdk.bake(input, [{ opId }, { opId }]);
      expect(result.output).toBe(text);
      expect(result.byteLength).toBe(new TextEncoder().encode(text).length);
      expect((await sdk.bake(input, steps)).output).toBe(
        Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join(' '),
      );
    });

    it('preserves the byte representation for binary SDK input', async () => {
      const bytes = new TextEncoder().encode('"é"');
      expect(await sdk.executeOperation(opId, bytes)).toBe(String.fromCharCode(...bytes));
      expect(await sdk.executeOperation(opId, Uint8Array.of(34, 233, 34))).toBe('"é"');
    });

    it('sends the same UTF-8 bytes to To Hex for escaped and literal characters', async () => {
      for (const input of [String.raw`"\u00e9"`, '"é"', new TextEncoder().encode('"é"')]) {
        expect((await sdk.bake(input, steps)).output).toBe('22 c3 a9 22');
      }
    });

    it('leaves raw non-UTF-8 bytes intact', async () => {
      const raw = Uint8Array.of(0x22, 0xe9, 0x22);
      expect((await sdk.bake(raw, steps)).output).toBe('22 e9 22');
    });
  });

  it('measures PHP serialized text in UTF-8 bytes', async () => {
    expect(renderText(await sdk.executeOperation('php-serialize', '"é"'))).toBe('s:2:"é";');
    expect(renderText(await sdk.executeOperation('php-serialize', '"😀"'))).toBe('s:4:"😀";');
    expect(JSON.parse(renderText(await sdk.executeOperation('php-deserialize', 's:4:"😀";')))).toBe(
      '😀',
    );
    for (const [json, expected] of [
      ['"é"', 's:2:"é";'],
      ['"😀"', 's:4:"😀";'],
      ['{"clé":"😀"}', 'a:1:{s:4:"clé";s:4:"😀";}'],
    ] as const) {
      const bytes = new TextEncoder().encode(json);
      expect(renderText(await sdk.executeOperation('php-serialize', bytes))).toBe(expected);
    }
    await expect(sdk.executeOperation('php-deserialize', 's:1:"é";')).rejects.toThrow(
      /Expected '"'/,
    );
  });

  it('keeps literal text and byte chains distinct for PHP serialization', async () => {
    expect(await sdk.executeOperation('php-serialize', '"Ã©"')).toBe('s:4:"Ã©";');
    expect(await sdk.executeOperation('php-deserialize', 's:4:"Ã©";')).toBe('"Ã©"');
    expect(await sdk.executeOperation('php-serialize', '"é"')).toBe('s:2:"é";');

    const hex = '22 c3 a9 22';
    const result = await sdk.bake(hex, [
      { opId: 'from-hex' },
      { opId: 'php-serialize' },
    ]);
    expect(result.error).toBeUndefined();
    expect(renderText(result.output)).toBe('s:2:"é";');
    expect(
      renderText(await sdk.executeOperation('php-serialize', new TextEncoder().encode('"é"'))),
    ).toBe('s:2:"é";');
    await expect(
      sdk.executeOperation('php-deserialize', new TextEncoder().encode('s:1:"é";')),
    ).rejects.toThrow(/Expected '"'/);
  });

  it('preserves a leading U+FEFF in PHP strings for text and byte inputs', async () => {
    const bom = '\uFEFF';
    const serialized = await sdk.executeOperation('php-serialize', `"${bom}abc"`);
    expect(serialized).toBe(`s:6:"${bom}abc";`);
    expect(await sdk.executeOperation('php-deserialize', serialized)).toBe(`"${bom}abc"`);

    const bytes = new TextEncoder().encode(`"${bom}abc"`);
    expect(renderText(await sdk.executeOperation('php-serialize', bytes))).toBe(
      `s:6:"${bom}abc";`,
    );
    const hex = '22 ef bb bf 61 62 63 22';
    const chain = await sdk.bake(hex, [
      { opId: 'from-hex' },
      { opId: 'php-serialize' },
      { opId: 'php-deserialize' },
    ]);
    expect(chain.error).toBeUndefined();
    expect(JSON.parse(renderText(chain.output))).toBe(`${bom}abc`);
  });

  it('replays detected JSON exactly for both text and byte inputs', async () => {
    for (const name of ['café', 'تهران', 'Ã©']) {
      const json = JSON.stringify({ name });
      for (const input of [json, new TextEncoder().encode(json)]) {
        const layer = (await sdk.autoDecode(input)).children[0]!;
        expect(layer.steps[0]?.opId).toBe('json-beautify');
        const replay = await sdk.bake(input, layer.steps);
        expect(replay.output).toBe(layer.output);
        expect(replay.byteLength).toBe(layer.byteLength);
        if (typeof input === 'string') expect(JSON.parse(layer.output)).toEqual({ name });
      }
    }
  });

  it('uses the last executed transformation for JSON text, including early returns', async () => {
    const json = { opId: 'json-minify' };
    const hex = { opId: 'to-hex' };
    const input = '"\\u00e9"';
    const result = await sdk.bake(input, [json, { opId: 'return' }, hex]);
    expect(result.output).toBe('"é"');
    expect(result.byteLength).toBe(4);
    expect((await sdk.bake(input, [json, { ...hex, disabled: true }])).output).toBe('"é"');
    expect((await sdk.bake(input, [json, hex, { ...json, disabled: true }])).output)
      .toBe('22 c3 a9 22');
  });

  it('encodes literal Data URI text as UTF-8 independently of escaped bytes', async () => {
    const steps = [{ opId: 'from-data-uri' }, { opId: 'to-hex' }];
    expect((await sdk.bake('data:,é%E4%B8%AD', steps)).output).toBe('c3 a9 e4 b8 ad');
    expect((await sdk.bake('data:,%FFÿ', steps)).output).toBe('ff c3 bf');
    expect((await sdk.bake('data:,£%41', steps)).output).toBe('c2 a3 41');
    expect((await sdk.bake('data:,é', steps)).output).toBe('c3 a9');
  });

  it('preserves binary Data URI input and bytes produced by earlier steps', async () => {
    const steps = [{ opId: 'from-data-uri' }, { opId: 'to-hex' }];
    const bytes = Uint8Array.from('data:,é%E4%B8%AD', (c) => c.charCodeAt(0));
    expect((await sdk.bake(bytes, steps)).output).toBe('e9 e4 b8 ad');
    expect((await sdk.bake('data:,data:,%E9%25FF', [{ opId: 'from-data-uri' }, ...steps])).output).toBe('e9 ff');
    expect((await sdk.bake('data:,%41\u00a0', steps)).output).toBe('41 c2 a0');
    expect((await sdk.bake(Uint8Array.from('data:,\u00a0', (c) => c.charCodeAt(0)), steps)).output).toBe('a0');
  });

  it('keeps SDK text through flow control until an operation produces bytes', async () => {
    const decode = { opId: 'from-data-uri' };
    const hex = { opId: 'to-hex' };
    const fork = { opId: 'fork' };
    const merge = { opId: 'merge' };
    const uri = 'data:,é%FF';
    expect((await sdk.bake(uri, [fork, merge, decode, hex])).output).toBe('c3 a9 ff');
    const skip = { opId: 'subsection', args: { Pattern: 'absent' } };
    expect((await sdk.bake(uri, [skip, hex, merge, decode, hex])).output).toBe('c3 a9 ff');
    const result = await sdk.bake(uri + '\n' + uri, [fork, decode, hex, merge]);
    expect(result.output).toBe('c3 a9 ff\nc3 a9 ff');
    const nested = await sdk.bake('data:,data:,%E9%25FF', [fork, decode, merge, decode, hex]);
    expect(nested.output).toBe('e9 ff');
  });

  it('keeps literal URI text through edits without re-encoding binary inputs', async () => {
    const decode = { opId: 'from-data-uri' };
    const hex = { opId: 'to-hex' };
    const clean = { opId: 'remove-whitespace' };
    const uri = 'data:,é%E4%B8%AD';
    const steps = [clean, decode, hex];
    const expected = 'c3 a9 e4 b8 ad';
    expect((await sdk.bake(uri, steps)).output).toBe(expected);
    expect((await sdk.bake('data:, é%E4%B8%AD', steps)).output).toBe(expected);
    expect((await sdk.bake(uri, [{ opId: 'to-lower-case' }, decode, hex])).output).toBe(expected);
    expect((await sdk.bake('data:,中%FF', [{ opId: 'to-lower-case' }, decode, hex])).output)
      .toBe('e4 b8 ad ff');
    const raw = Uint8Array.from(uri, (c) => c.charCodeAt(0));
    expect((await sdk.bake(raw, steps)).output).toBe('e9 e4 b8 ad');
    expect((await sdk.bake(raw.buffer, steps)).output).toBe('e9 e4 b8 ad');
    expect((await sdk.bake('data:,data:,%E9%25FF', [decode, ...steps])).output).toBe('e9 ff');
  });

  it('keeps SDK text as text through whitespace edits and encodes it once for JSON', async () => {
    const edits = ['remove-whitespace', 'trim-lines', 'strip-html', 'strip-comments', 'xml-minify', 'to-table'];
    for (const opId of edits) {
      expect((await sdk.bake('Россия', [{ opId }])).output, opId).toBe('Россия');
      for (const [json, hex] of [
        ['{"a":"à"}', '7b 22 61 22 3a 22 c3 a0 22 7d'],
        ['{"a":"Р"}', '7b 22 61 22 3a 22 d0 a0 22 7d'],
      ] as const) {
        const steps = [{ opId }, { opId: 'json-minify' }];
        expect((await sdk.bake(json, steps)).output, opId).toBe(json);
        expect((await sdk.bake(json, [...steps, { opId: 'to-hex' }])).output, opId).toBe(hex);
        const bytes = new TextEncoder().encode(json);
        expect((await sdk.bake(bytes, [...steps, { opId: 'to-hex' }])).output, opId).toBe(hex);
      }
    }
  });

  it('does not mistake literal SDK text for UTF-8 bytes in whitespace edits', async () => {
    const edits = ['remove-whitespace', 'trim-lines', 'strip-html', 'strip-comments', 'xml-minify', 'to-table'];
    const text = 'A\u00c2\u00a0';
    for (const opId of edits) {
      expect(await sdk.executeOperation(opId, text), opId).toBe('A\u00c2');
      const fork = [{ opId: 'fork' }, { opId }, { opId: 'merge' }];
      expect((await sdk.bake(text + '\n' + text, fork)).output, opId).toBe('A\u00c2\nA\u00c2');
      const bytes = new TextEncoder().encode(text);
      expect((await sdk.bake(bytes, [{ opId }, { opId: 'to-hex' }])).output, opId).toBe('41 c3 82');
      expect((await sdk.bake('é', [{ opId }, { opId: 'to-upper-case' }])).output, opId).toBe('É');
    }
  });

  it('serializes SDK text and bytes to PHP after a whitespace edit', async () => {
    const edits = ['remove-whitespace', 'trim-lines', 'strip-html', 'strip-comments', 'xml-minify', 'to-table'];
    for (const opId of edits) {
      const steps = [{ opId }, { opId: 'php-serialize' }];
      for (const input of ['"é"', new TextEncoder().encode('"é"')]) {
        expect(renderText((await sdk.bake(input, steps)).output), opId).toBe('s:2:"é";');
      }
      const upper = [{ opId }, { opId: 'to-upper-case' }, { opId: 'php-serialize' }];
      expect((await sdk.bake('"Ã©"', upper)).output, opId).toBe('s:4:"Ã©";');
    }
  });

  it('preserves untouched URI text when merging sections and forgiving forks', async () => {
    const decode = { opId: 'from-data-uri' };
    const hex = { opId: 'to-hex' };
    const merge = { opId: 'merge' };
    const header = { opId: 'subsection', args: { Pattern: 'data' } };
    const lower = { opId: 'to-lower-case' };
    const uri = 'data:,é%E4%B8%AD';
    const edited = await sdk.bake(uri, [header, lower, merge, decode, hex]);
    expect(edited.output).toBe('c3 a9 e4 b8 ad');

    const section = { opId: 'subsection', args: { Pattern: 'data:,%FF' } };
    const mixed = 'data:,édata:,%FF';
    expect((await sdk.bake(mixed, [section, decode, merge, decode, hex])).output).toBe('c3 a9 ff');
    const fork = { opId: 'fork', args: { 'Split on': '|', 'Join with': '' } };
    const joined = await sdk.bake('data:,data:,%FF|é', [fork, decode, merge, decode, hex]);
    expect(joined.output).toBe('ff c3 a9');
    const nested = [fork, section, decode, merge, merge, decode, hex];
    expect((await sdk.bake(mixed, nested)).output).toBe('c3 a9 ff');
    const raw = Uint8Array.from(mixed, (c) => c.charCodeAt(0));
    expect((await sdk.bake(raw, nested)).output).toBe('e9 ff');
  });

  it('leaves other SDK recipes and compressed code units alone', async () => {
    const decode = { opId: 'from-data-uri' };
    const lower = { opId: 'to-lower-case' };
    const hex = { opId: 'to-hex' };
    expect((await sdk.bake('É', [lower, hex])).output).toBe('e9');
    expect((await sdk.bake('É', [lower, { ...decode, disabled: true }, hex])).output).toBe('e9');

    const args = { 'Compression format': 'UTF-16' };
    const packed = await sdk.executeOperation('lzstring-compress', 'data:,%C3%A9', args);
    const unpack = { opId: 'lzstring-decompress', args };
    expect((await sdk.bake(packed, [unpack, decode, hex])).output).toBe('c3 a9');
  });

  it('preserves UTF-8 across punycode, html entities, unicode formatting and charcode in SDK', async () => {
    const utf8 = new TextEncoder().encode('café 😀');
    const hex = { opId: 'to-hex' };

    // SDK strings and UTF-8 bytes both use Unicode code points and emit UTF-8 downstream.
    expect((await sdk.bake('é 😀', [{ opId: 'to-charcode' }])).output).toBe('e9 20 1f600');
    expect((await sdk.bake(utf8, [{ opId: 'to-charcode' }])).output).toBe('63 61 66 e9 20 1f600');
    expect((await sdk.bake('e9 20 1f600', [{ opId: 'from-charcode' }, hex])).output).toBe(
      'c3 a9 20 f0 9f 98 80',
    );
    expect((await sdk.bake('xn--gba5c', [{ opId: 'from-punycode' }, hex])).output).toBe('c3 83 c2 a9');
    expect((await sdk.bake('xn--gba5c', [{ opId: 'from-punycode' }, { opId: 'to-punycode' }])).output).toBe(
      'xn--gba9i',
    );
    expect((await sdk.bake('xn--gba9i', [{ opId: 'from-punycode' }, { opId: 'to-punycode' }])).output).toBe(
      'xn--gba9i',
    );
    expect((await sdk.bake('xn--e28h.example', [{ opId: 'from-punycode' }, hex])).output).toBe(
      'f0 9f 98 80 2e 65 78 61 6d 70 6c 65',
    );
    expect(
      (await sdk.bake(utf8, [{ opId: 'to-html-entity', args: { 'Convert all characters': true, Format: 'Hex' } }])).output,
    ).toBe('&#x63;&#x61;&#x66;&#xe9;&#x20;&#x1f600;');
    expect(
      (await sdk.bake(utf8, [{ opId: 'unicode-text-format', args: { Underline: true } }, hex])).output,
    ).toBe(
      (await sdk.bake(new TextEncoder().encode('c\u0332a\u0332f\u0332é\u0332 \u0332😀\u0332'), [hex])).output,
    );

    // Invalid UTF-8 bytes keep the raw-byte fallback in To Charcode.
    const invalidUtf8 = Uint8Array.of(0x41, 0xff, 0x00, 0x80);
    expect((await sdk.bake(invalidUtf8, [{ opId: 'to-charcode' }])).output).toBe('41 ff 0 80');

    // Write-only text ops do not pre-encode input when trackText is active (e.g. JSON or Data URI downstream).
    expect(
      (await sdk.bake('7b 22 61 22 3a 22 e9 22 7d', [{ opId: 'from-charcode' }, { opId: 'json-minify' }])).output,
    ).toBe('{"a":"é"}');
    expect(
      (await sdk.bake('{"a":"é"}', [{ opId: 'to-charcode' }, { opId: 'from-charcode' }, { opId: 'json-minify' }])).output,
    ).toBe('{"a":"é"}');

    // Standalone SDK literal strings stay distinct from pre-encoded UTF-8 bytes and keep leading U+FEFF.
    const literalMojibake = '\u00C3\u00A9';
    expect(await sdk.executeOperation('to-charcode', literalMojibake)).toBe('c3 a9');
    expect(await sdk.executeOperation('to-charcode', new TextEncoder().encode(literalMojibake))).toBe('c3 a9');
    expect(await sdk.executeOperation('to-charcode', Uint8Array.of(0xc3, 0xa9))).toBe('e9');
    expect(await sdk.executeOperation('to-charcode', '\uFEFFa')).toBe('feff 61');
    expect(await sdk.executeOperation('to-charcode', new TextEncoder().encode('\uFEFFa'))).toBe('feff 61');
    expect(
      await sdk.executeOperation('to-html-entity', literalMojibake, {
        'Convert all characters': true,
        Format: 'Numeric',
      }),
    ).toBe('&#195;&#169;');
    expect(
      await sdk.executeOperation('to-html-entity', Uint8Array.of(0xc3, 0xa9), {
        'Convert all characters': true,
        Format: 'Numeric',
      }),
    ).toBe('&#233;');
    expect(
      await sdk.executeOperation('to-html-entity', '\uFEFFa', {
        'Convert all characters': true,
        Format: 'Hex',
      }),
    ).toBe('&#xfeff;&#x61;');
    expect(
      (await sdk.bake(literalMojibake, [{ opId: 'unicode-text-format', args: { Underline: true } }, hex])).output,
    ).toBe(
      (await sdk.bake(new TextEncoder().encode('Ã\u0332©\u0332'), [hex])).output,
    );

    // Whitespace edits compose cleanly with tracked text readers and write-only text ops + PHP serialization.
    expect(
      (await sdk.bake('A\u00c2\u00a0', [{ opId: 'remove-whitespace' }, { opId: 'to-charcode' }])).output,
    ).toBe('41 c2');
    expect(
      (await sdk.bake(new TextEncoder().encode('A\u00c2\u00a0'), [{ opId: 'remove-whitespace' }, { opId: 'to-charcode' }])).output,
    ).toBe('41 c2');
    expect(
      (await sdk.bake('22 e9 22', [{ opId: 'from-charcode' }, { opId: 'php-serialize' }])).output,
    ).toBe('s:2:"é";');
  });

  it('preserves a sliced binary input through compression', async () => {
    const bytes = new Uint8Array(1024 * 1024 + 2).fill(0xff).subarray(1, -1);
    const result = await sdk.bake(bytes, [{ opId: 'gzip' }, { opId: 'gunzip' }]);
    expect(result.error).toBeUndefined();
    expect(result.output).toBe('\xff'.repeat(bytes.length));
  });
  it('limits expanded bytes while reading even if the consumer declares a smaller limit', async () => {
    const compressed = await browserProvider.transform(Uint8Array.of(1, 2, 3, 4), 'deflate', true);
    await expect(browserProvider.transform(compressed, 'deflate', false, 3)).rejects.toThrow(
      /limit/,
    );
    await expect(browserProvider.transform(compressed, 'deflate', false, 4)).resolves.toEqual(
      Uint8Array.of(1, 2, 3, 4),
    );
  });
  it('bounds memory parameters from encoded password hashes', () => {
    expect(() =>
      argon2({
        password: new Uint8Array(),
        salt: new Uint8Array(8),
        type: 2,
        passes: 1,
        parallelism: 1,
        tagLength: 32,
        memoryKiB: 2 ** 31,
      }),
    ).toThrow(/limit/);
  });

  it('rejects detached ArrayBuffer and detached Uint8Array views with INVALID_INPUT', async () => {
    const view = Uint8Array.of(65);
    const buffer = view.buffer;
    structuredClone(buffer, { transfer: [buffer] });

    await expect(sdk.bake(buffer, [])).rejects.toMatchObject({
      name: 'DecodeBoxError',
      code: 'INVALID_INPUT',
    });
    await expect(sdk.bake(view, [])).rejects.toMatchObject({
      name: 'DecodeBoxError',
      code: 'INVALID_INPUT',
    });
  });

  it('ignores shadowed length on Uint8Array inputs', async () => {
    const bytes = Uint8Array.of(65, 66, 67);
    Object.defineProperty(bytes, 'length', { value: 0 });
    expect((await sdk.bake(bytes, [])).output).toBe('ABC');

    const sliced = Uint8Array.of(65, 66, 67, 68).subarray(1, 3);
    Object.defineProperty(sliced, 'length', { value: 0 });
    expect((await sdk.bake(sliced, [])).output).toBe('BC');
  });

  it('accepts cross-realm plain recipe steps, argument maps, and options while rejecting non-plain objects', async () => {
    const steps = runInNewContext('[{ opId: "to-base64" }]');
    expect((await sdk.bake('A', steps)).output).toBe('QQ==');

    const args = runInNewContext('({ Radix: 16 })');
    expect(await sdk.executeOperation('to-base', '255', args)).toBe('ff');

    const decodeOpts = runInNewContext('({ maxDepth: 2 })');
    const decoded = await sdk.autoDecode('SGVsbG8=', decodeOpts);
    expect(decoded.children[0]?.output).toBe('Hello');

    const foreignDate = runInNewContext('new Date()');
    await expect(sdk.autoDecode('SGVsbG8=', foreignDate)).rejects.toMatchObject({
      name: 'DecodeBoxError',
      code: 'INVALID_INPUT',
    });

    const foreignInstance = runInNewContext('new (class Custom {})()');
    await expect(sdk.bake('A', [{ opId: 'to-base64', args: foreignInstance }])).rejects.toMatchObject({
      name: 'DecodeBoxError',
      code: 'INVALID_INPUT',
    });

    const customNullProto = Object.create(Object.create(null));
    await expect(sdk.autoDecode('SGVsbG8=', customNullProto)).rejects.toMatchObject({
      name: 'DecodeBoxError',
      code: 'INVALID_INPUT',
    });

    const spoofedDisabled = Object.create({
      __proto__: null,
      hasOwnProperty: false,
      disabled: true,
    }) as { opId: string };
    spoofedDisabled.opId = 'to-base64';
    await expect(sdk.bake('A', [spoofedDisabled])).rejects.toMatchObject({
      name: 'DecodeBoxError',
      code: 'INVALID_INPUT',
    });

    const localTagged = { opId: 'to-base64', [Symbol.toStringTag]: 'Step' };
    const foreignTagged = runInNewContext('({ opId: "to-base64", [Symbol.toStringTag]: "Step" })');
    expect((await sdk.bake('A', [localTagged])).output).toBe('QQ==');
    expect((await sdk.bake('A', [foreignTagged])).output).toBe('QQ==');

    const localThrowingTag = {
      opId: 'to-base64',
      get [Symbol.toStringTag]() {
        throw new TypeError('boom');
      },
    };
    const foreignThrowingTag = runInNewContext(
      '({ opId: "to-base64", get [Symbol.toStringTag]() { throw new TypeError("boom"); } })',
    );
    expect((await sdk.bake('A', [localThrowingTag])).output).toBe('QQ==');
    expect((await sdk.bake('A', [foreignThrowingTag])).output).toBe('QQ==');
  });
});
