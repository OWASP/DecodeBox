import { describe, expect, it } from 'vitest';
import { autoDecode, bake, detect, identify, lastLayer, terminusOf, toChain } from '../../src/engine/index';
import { findBestCandidates, findEmbedded, KINDS } from '../../src/engine/detection/embedded';
import { getOperation } from '../../src/engine/operations';
import { shortCandidates } from '../../src/engine/detection/short';
import type { RecipeStep } from '../../src/engine/types';

function utf8Base64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

function wrap(value: string, times: number): string {
  let out = value;
  for (let i = 0; i < times; i++) out = btoa(out);
  return out;
}

async function run(input: string, steps: RecipeStep[]): Promise<string> {
  const result = await bake(input, { id: 'test', name: 'test', steps });
  expect(result.error).toBeUndefined();
  return result.output;
}

async function encodeHexLines(input: string, delimiter: string, bytesPerLine: number): Promise<string> {
  const operation = getOperation('to-hex');
  if (!operation) throw new Error('Missing To Hex operation');

  const args = operation.args.map((argument) => ({
    ...argument,
    value:
      argument.name === 'Delimiter'
        ? delimiter
        : argument.name === 'Bytes per line'
          ? bytesPerLine
          : argument.value,
  }));
  return Promise.resolve(operation.run(input, args));
}

describe('depth', () => {
  /*
   * Six layers was the old limit, and the old limit is the bug: anything
   * wrapped more than six times ended with "there may be another layer below
   * this" rather than with the payload.
   */
  for (const times of [8, 12, 20, 24]) {
    it(`unwraps ${times} layers of Base64 without hitting a limit`, async () => {
      const root = await autoDecode(wrap('the flag is here', times));
      const chain = toChain(root);

      expect(chain).toHaveLength(times + 1);
      expect(lastLayer(root).output).toBe('the flag is here');
      expect(terminusOf(root)?.reason).toBe('plain');
      expect(terminusOf(root)?.complete).toBe(true);
    });
  }

  it('still stops for a reason that is not the depth limit', async () => {
    const root = await autoDecode('The deployment failed twice last night and nobody was paged.');
    expect(terminusOf(root)?.reason).toBe('plain');
  });
});

describe('text that is not ASCII', () => {
  /*
   * Decoded output used to be scored on printable ASCII bytes alone, which
   * declared every language needing more than one byte per character to be
   * binary noise. Base64 of Persian decoded perfectly and then scored 0.15.
   */
  const samples: Array<[string, string]> = [
    ['Persian', 'سلام دنیا، این یک پیام است'],
    ['Chinese', '这是一个测试消息'],
    ['French', 'café au lait très chaud'],
    ['Emoji', 'deploy failed ☕ retry later'],
    ['ASCII', 'hello world this is a message'],
  ];

  for (const [name, text] of samples) {
    it(`detects Base64 of ${name} text`, async () => {
      const encoded = utf8Base64(text);

      const [best] = await detect(encoded);
      expect(best?.id).toBe('from-base64');
      expect(best?.confidence ?? 0).toBeGreaterThanOrEqual(0.55);

      const root = await autoDecode(encoded);
      expect(toChain(root)).toHaveLength(2);
      expect(lastLayer(root).output).toBe(
        String.fromCharCode(...new TextEncoder().encode(text)),
      );
    });
  }
});

describe('input too short for the ordinary detectors', () => {
  it('reads bW1k as Base64', async () => {
    const [best] = shortCandidates('bW1k');
    expect(best?.format).toBe('Base64');
    expect(best?.preview).toBe('mmd');

    expect(lastLayer(await autoDecode('bW1k')).output).toBe('mmd');
  });

  it('reads short hex when it carries a hex letter', () => {
    expect(shortCandidates('6f6b6f')[0]?.preview).toBe('oko');
  });

  it('refuses a plain number that happens to be even-length', () => {
    expect(shortCandidates('505050')).toHaveLength(0);
  });

  it('refuses an ordinary lower-case word', () => {
    for (const word of ['test', 'abcd', 'code', 'mood', 'java']) {
      expect(shortCandidates(word), word).toHaveLength(0);
    }
  });

  it('refuses a decode that is not valid UTF-8 or is a control character', () => {
    expect(shortCandidates('//9/')).toHaveLength(0);
    expect(shortCandidates('A1B2')).toHaveLength(0);
  });

  it('says nothing about input the ordinary detectors can judge', () => {
    expect(shortCandidates('dGVzdGluZw==')).toHaveLength(0);
  });
});

describe('encoded data inside something larger', () => {
  it('finds Base64 glued to a prefix of ordinary text', async () => {
    const [find] = findEmbedded('testbTRzaA==');

    expect(find?.format).toBe('Base64');
    expect(find?.offset).toBe(4);
    expect(find?.source).toBe('bTRzaA==');
    expect(find?.decoded).toBe('m4sh');

    expect(await run('testbTRzaA==', find?.steps ?? [])).toBe('m4sh');
  });

  it('reports it on the input layer of a decode', async () => {
    const root = await autoDecode('testbTRzaA==');
    expect(root.embedded?.[0]?.decoded).toBe('m4sh');
  });

  it('finds a payload in the middle of a line', async () => {
    const line = 'msg=[dGhlIHNlY3JldCBpcyBoZXJl] level=warn';
    const [find] = findEmbedded(line);

    expect(find?.decoded).toBe('the secret is here');
    expect(await run(line, find?.steps ?? [])).toBe('the secret is here');
  });

  it('finds hex embedded in a sentence', () => {
    const [find] = findEmbedded('the key is 68656c6c6f20776f726c64 ok');
    expect(find?.format).toBe('Hex');
    expect(find?.decoded).toBe('hello world');
  });

  it('finds a JWT in a log line', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.abc';
    const [find] = findEmbedded(`GET /api 401 authorization=Bearer ${jwt}`);

    expect(find?.format).toBe('JWT');
    expect(find?.decoded).toContain('HS256');
  });

  it('says nothing about data that decodes as a whole', () => {
    expect(findEmbedded(utf8Base64('the whole thing is Base64 and nothing else'))).toHaveLength(0);
  });

  it('says nothing about ordinary prose', () => {
    expect(
      findEmbedded('The deployment failed twice last night and nobody was paged about it.'),
    ).toHaveLength(0);
    expect(findEmbedded('Please review the attached quarterly figures before Thursday.')).toHaveLength(0);
  });
});

describe('formats that were invisible', () => {
  it('detects colon-delimited hex and decodes it to text', async () => {
    const input = '48:65:6c:6c:6f:20:77:6f:72:6c:64:21';
    const [candidate] = (await detect(input)).filter((item) => item.id === 'from-hex');

    expect(candidate).toBeDefined();
    expect(candidate?.format).toBe('Hex');
    expect(await run(input, candidate?.steps ?? [])).toBe('Hello world!');
  });

  it('detects and decodes multiline colon-delimited To Hex output', async () => {
    const input = await encodeHexLines('Hello world!', 'Colon', 6);
    expect(input).toBe('48:65:6c:6c:6f:20\n77:6f:72:6c:64:21');

    const candidate = (await detect(input)).find((item) => item.id === 'from-hex');
    expect(candidate?.format).toBe('Hex');
    expect(await run(input, candidate?.steps ?? [])).toBe('Hello world!');
  });

  it('detects and decodes multiline comma-delimited To Hex output', async () => {
    const input = await encodeHexLines('Hello world!', 'Comma', 6);
    expect(input).toBe('48,65,6c,6c,6f,20\n77,6f,72,6c,64,21');

    const candidate = (await detect(input)).find((item) => item.id === 'from-hex');
    expect(candidate?.format).toBe('Hex');
    expect(await run(input, candidate?.steps ?? [])).toBe('Hello world!');
  });

  it('detects prefixed, spaced, hyphenated, comma-delimited and plain hex', async () => {
    const inputs = [
      '0x48:65:6c:6c',
      '48 65 6c 6c',
      '4865 6c6c 6f21',
      'deadbeef cafebabe',
      '48656c6c\n6f21776f',
      '48-65-6c-6c',
      '48,65,6c,6c',
      '48656c6c',
    ];

    for (const input of inputs) {
      expect((await detect(input)).some((item) => item.id === 'from-hex'), input).toBe(true);
    }
  });

  it('preserves MAC address identification for six colon-separated octets', async () => {
    const result = await identify('48:65:6c:6c:6f:21');

    expect(result?.matches.some((match) => match.name === 'MAC address')).toBe(true);
  });

  it('does not offer Hex for invalid or odd-nibble colon-delimited input', async () => {
    for (const input of [
      '48:65:6c:6c:6f:2',
      '48:65:gg:6c:6f:21',
      '48::65::6c',
      '48-6-6c-6-6f-21',
      '48:65-6c,6c',
      '48:65:6c:6c:6f:20\n77,6f,72,6c,64,21',
    ]) {
      expect((await detect(input)).some((item) => item.id === 'from-hex'), input).toBe(false);
    }
  });

  /*
   * Each of these encodes cleanly and then was not recognised on the way
   * back. Braille is the sharpest case: its alphabet lives outside ASCII, so
   * the pattern was being matched against UTF-8 bytes and could never hit.
   */
  const roundTrips: Array<[string, string]> = [
    ['to-braille', 'from-braille'],
    ['to-base45', 'from-base45'],
    ['to-decimal', 'from-decimal'],
    ['to-base85', 'from-base85'],
    ['to-base32', 'from-base32'],
    ['to-base58', 'from-base58'],
    ['to-morse', 'from-morse'],
    ['to-binary', 'from-binary'],
    ['to-octal', 'from-octal'],
    ['to-uuencode', 'from-uuencode'],
  ];

  const sentence = 'The deployment failed twice last night and nobody was paged about it.';

  for (const [encoder, decoder] of roundTrips) {
    it(`recognises what ${encoder} produces`, async () => {
      const op = getOperation(encoder);
      expect(op, encoder).toBeDefined();

      const step: RecipeStep = {
        uid: encoder,
        opId: encoder,
        args: (op?.args ?? []).map((a) => ({ ...a })),
        disabled: false,
      };
      const encoded = await run(sentence, [step]);

      const [best] = await detect(encoded);
      expect(best?.id, `${encoder} -> ${best?.id ?? 'nothing'}`).toBe(decoder);
      expect(best?.confidence ?? 0).toBeGreaterThanOrEqual(0.55);
    });
  }

  it('does not read an ordinary column of numbers as bytes', async () => {
    for (const numbers of ['1024 2048 4096 8192 16384', '1999 2001 2004 2007 2011', '1 2 3 4 5 6 7 8']) {
      const found = await detect(numbers);
      expect(found.some((c) => c.id === 'from-decimal'), numbers).toBe(false);
    }
  });
});

describe('guessing by brute force', () => {
  const sentence = 'The deployment failed twice last night and nobody was paged about it.';

  it('still finds a real rotation', async () => {
    const rot13 = sentence.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= 'Z' ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
    });

    const [best] = await detect(rot13);
    expect(best?.format).toBe('ROT13');
  });

  /*
   * A log line with a Base64 blob in it reads poorly, so some rotation of it
   * always reads slightly better. That used to be enough to announce ROT5.
   */
  it('does not call an ordinary log line a rotation', async () => {
    const line =
      '2026-09-20 11:02:14 WARN auth: user=admin token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' +
      '.eyJzdWIiOiI0MiJ9.sig payload=aHR0cDovLzE5Mi4xNjguMS45OS9hLnBzMQ==';

    const found = await detect(line);
    expect(found.some((c) => c.id.startsWith('brute-rot')), 'claimed a rotation').toBe(false);
  });
});

describe('embedded detection candidate limits', () => {
  it('finds many valid non-overlapping embedded Base64 candidates', () => {
    const count = 1024;
    const payload = 'dGhlIHNlY3JldA==';
    const input = Array.from({ length: count }, () => payload).join('!');

    expect(input.length).toBeLessThanOrEqual(64 * 1024);

    const result = findEmbedded(input, count);

    expect(result).toHaveLength(count);
    expect(result.every((item) => item.decoded === 'the secret')).toBe(true);
  });

  for (const count of [63, 64, 65, 255, 256, 257]) {
    it(`finds a valid Base64 payload after ${count} invalid candidates`, async () => {
      const decoys = Array.from({ length: count }, () => 'AAAAAAAA').join('!');
      const input = `${decoys}!token=dGhlIHNlY3JldA==`;

      const result = await autoDecode(input);

      expect(result.embedded?.map((item) => item.decoded)).toContain('the secret');
    });
  }

  for (const count of [4095, 4096, 4097]) {
    it(`finds a valid Base64 payload after ${count} invalid candidates`, () => {
      const decoys = Array.from({ length: count }, () => 'AAAAAAAA').join('!');
      const input = `${decoys}!token=dGhlIHNlY3JldA==`;

      expect(input.length).toBeLessThanOrEqual(64 * 1024);

      const result = findEmbedded(input);

      expect(result.some((item) => item.decoded === 'the secret')).toBe(true);
    });
  }

  it('finds a valid Base64 payload near the end of the 64 KiB scan window', () => {
    const valid = 'dGhlIHNlY3JldA==';
    const input = '!'.repeat(64 * 1024 - valid.length) + valid;

    expect(input.length).toBe(64 * 1024);

    const result = findEmbedded(input);

    expect(result.some((item) => item.decoded === 'the secret')).toBe(true);
  });

  it('finds a valid payload after many long malformed Base64 candidates', async () => {
    const decoys = Array.from({ length: 257 }, () => 'A'.repeat(64)).join('!');
    const input = `${decoys}!token=dGhlIHNlY3JldA==`;

    const result = await autoDecode(input);

    expect(result.embedded?.map((item) => item.decoded)).toContain('the secret');
  });

  it('finds a valid payload after 513 long malformed Base64 candidates', async () => {
    const decoys = Array.from({ length: 513 }, () => 'A'.repeat(64)).join('!');
    const input = `${decoys}!token=dGhlIHNlY3JldA==`;

    const result = await autoDecode(input);

    expect(result.embedded?.map((item) => item.decoded)).toContain('the secret');
  });

  it('finds Hex after 64 invalid Base64 candidates', () => {
    const decoys = Array.from({ length: 64 }, () => '////////').join('!');
    const result = findEmbedded(`${decoys}!hex=74686520736563726574`);

    expect(result.some((item) => item.format === 'Hex' && item.decoded === 'the secret')).toBe(true);
  });

  it('finds URL encoding after 64 invalid Base64 candidates', () => {
    const decoys = Array.from({ length: 64 }, () => 'AAAAAAAA').join('!');
    const result = findEmbedded(`${decoys}!token=%74%68%65%20%73%65%63%72%65%74`);

    expect(result.some((item) => item.format === 'URL encoding' && item.decoded === 'the secret')).toBe(true);
  });

  it('handles a 64 KiB input containing many malformed candidates', () => {
    const input = ('AAAAAAAA!').repeat(8192).slice(0, 64 * 1024);

    expect(findEmbedded(input)).toEqual([]);
  });
});

describe('the embedded scan obeys the stop callback', () => {
  const input = 'testbTRzaA== testbTRzaA==';

  it('stops before the first candidate when the budget is already gone', () => {
    let calls = 0;
    const found = findEmbedded(input, 4, () => {
      calls += 1;
      return true;
    });
    expect(calls).toBe(1);
    expect(found).toEqual([]);
  });

  it('does not resume in another pass or kind after a one-shot stop', () => {
    let calls = 0;
    const found = findEmbedded(input, 4, () => {
      // Check JWT and Base64, accept the first full run for windowing, then stop.
      calls += 1;
      return calls === 4;
    });
    expect(calls).toBe(4);
    expect(found).toEqual([]);
  });
});

describe('the embedded candidate scan checks the budget inside both passes', () => {
  const base64 = KINDS.find((kind) => kind.format === 'Base64');
  if (!base64) throw new Error('Base64 embedded kind is missing');

  // Three full candidates that each decode to text without needing shifted windows.
  const fullCandidates = Array.from({ length: 3 }, () => 'dGhlIHNlY3JldA==').join(' ');

  it('stops between full candidate checks in the first pass', () => {
    let checks = 0;
    const results = findBestCandidates(base64, fullCandidates, fullCandidates, () => {
      checks += 1;
      return checks > 1;
    });

    expect(checks).toBe(2);
    expect(results).toHaveLength(1);
    expect(results[0]?.best.decoded).toBe('the secret');
  });

  it('does not start queued windows after a first-pass stop', () => {
    const text = 'testbTRzaA== testbTRzaA==';
    let checks = 0;
    const results = findBestCandidates(base64, text, text, () => ++checks === 2);

    expect(checks).toBe(2);
    expect(results).toEqual([]);
  });

  it('stops between shifted-window decode attempts in the second pass', () => {
    // Check the full run, try the first shifted window, then stop before the second.
    const text = 'testbTRzaA==';
    let checks = 0;
    const results = findBestCandidates(base64, text, text, () => {
      checks += 1;
      return checks > 2;
    });

    expect(checks).toBe(3);
    expect(results).toEqual([]);
  });

  it('does not process another candidate after the stop condition fires', () => {
    const text = Array.from({ length: 2 }, () => 'testbTRzaA==').join(' ');
    let checks = 0;
    const results = findBestCandidates(base64, text, text, () => {
      checks += 1;
      // Two full candidates are checked in the first pass. In the second pass
      // the first candidate succeeds on its fourth shifted window, and the
      // callback fires before the second candidate's fourth attempt.
      return checks === 10;
    });

    expect(checks).toBe(10);
    expect(results).toHaveLength(1);
    expect(results[0]?.best.decoded).toBe('m4sh');
  });
});

describe('Base64url (-/_) detection, autoDecode, and embedded scanning', () => {
  it('detects and auto-decodes trailing-underscore Base64url and replays the suggested recipe identically', async () => {
    const input = 'SGVsbG8gd29ybGQhIFdoYXQ_';
    const expected = 'Hello world! What?';

    const candidates = await detect(input);
    const b64 = candidates.find((c) => c.id === 'from-base64');
    expect(b64).toBeDefined();
    expect(b64?.format).toBe('Base64url');
    expect(b64?.preview).toBe(expected);
    expect(await run(input, b64!.steps)).toBe(expected);

    const root = await autoDecode(input);
    expect(root.embedded).toBeUndefined();
    const chain = toChain(root);
    expect(chain).toHaveLength(2);
    expect(chain[1]?.output).toBe(expected);
    expect(await run(input, chain[1]!.steps)).toBe(expected);
  });

  it('detects and auto-decodes mid-string Base64url without throwing on incomplete final group', async () => {
    const input = 'SGVsbG8_IFdvcmxkIQ';
    const expected = 'Hello? World!';

    const candidates = await detect(input);
    const b64 = candidates.find((c) => c.id === 'from-base64');
    expect(b64).toBeDefined();
    expect(b64?.format).toBe('Base64url');
    expect(b64?.preview).toBe(expected);
    expect(await run(input, b64!.steps)).toBe(expected);

    const root = await autoDecode(input);
    expect(root.embedded).toBeUndefined();
    const chain = toChain(root);
    expect(chain).toHaveLength(2);
    expect(chain[1]?.output).toBe(expected);
    expect(await run(input, chain[1]!.steps)).toBe(expected);
  });

  it('claims the full 24-character span for embedded Base64url payloads', async () => {
    const input = 'token=SGVsbG8gd29ybGQhIFdoYXQ_';
    const expected = 'Hello world! What?';

    const found = findEmbedded(input);
    expect(found).toHaveLength(1);
    expect(found[0]?.format).toBe('Base64url');
    expect(found[0]?.offset).toBe(6);
    expect(found[0]?.length).toBe(24);
    expect(found[0]?.decoded).toBe(expected);
    expect(await run(input, found[0]!.steps)).toBe(expected);
  });

  it('treats HTTP path separators as boundaries and preserves offsets for recipe replay', async () => {
    const source = 'SGVsbG8_IFdoYXQ_';
    for (const input of [
      `https://example.org/${source}`,
      `GET http://example.org/docs/${source}/view?x=1 HTTP/1.1`,
    ]) {
      const expected = {
        format: 'Base64url',
        source,
        offset: input.indexOf(source),
        length: source.length,
        decoded: 'Hello? What?',
      };
      const found = findEmbedded(input);
      expect(found, input).toMatchObject([expected]);
      expect(await run(input, found[0]!.steps)).toBe(expected.decoded);
      const root = await autoDecode(input);
      expect(root.embedded, input).toMatchObject([expected]);
      expect(await run(input, root.embedded![0]!.steps)).toBe(expected.decoded);
    }
  });

  it('keeps slashes in standard Base64 query values and rejects mixed query values', async () => {
    const prefix = 'https://example.org/docs?token=';
    const source = 'SGVsbG8/IFdvcmxkIQ==';
    const input = prefix + source;
    const found = findEmbedded(input);
    expect(found).toMatchObject([{
      format: 'Base64',
      offset: prefix.length,
      source,
      decoded: 'Hello? World!',
    }]);
    expect(await run(input, found[0]!.steps)).toBe('Hello? World!');
    expect(findEmbedded(prefix + 'SGk_IFdoYXQ/')).toEqual([]);
  });

  it('preserves standard Base64 extraction when preceded by a hyphenated prefix', async () => {
    const cases = [
      {
        input: 'label-SGVsbG8gV29ybGQ=',
        offset: 6,
        length: 16,
        expected: 'Hello World',
      },
      {
        input: 'label-SGVsbG8gd29ybGQhIFdoYXQ/',
        offset: 6,
        length: 24,
        expected: 'Hello world! What?',
      },
      {
        input: 'my-label-SGVsbG8/IFdvcmxkIQ==',
        offset: 9,
        length: 20,
        expected: 'Hello? World!',
      },
    ];

    for (const { input, offset, length, expected } of cases) {
      const found = findEmbedded(input);
      expect(found, input).toHaveLength(1);
      expect(found[0]?.format, input).toBe('Base64');
      expect(found[0]?.offset, input).toBe(offset);
      expect(found[0]?.length, input).toBe(length);
      expect(found[0]?.decoded, input).toBe(expected);
      expect(await run(input, found[0]!.steps), input).toBe(expected);

      const root = await autoDecode(input);
      expect(root.embedded, input).toHaveLength(1);
      expect(root.embedded?.[0]?.format, input).toBe('Base64');
      expect(root.embedded?.[0]?.decoded, input).toBe(expected);
      expect(await run(input, root.embedded![0]!.steps), input).toBe(expected);
    }
  });

  it('handles padded Base64url consistently across detect, autoDecode, and embedded scanning', async () => {
    const input = 'SGVsbG8_IFdvcmxkIQ==';
    const expected = 'Hello? World!';

    const candidates = await detect(input);
    const b64 = candidates.find((c) => c.id === 'from-base64');
    expect(b64).toBeDefined();
    expect(b64?.format).toBe('Base64url');
    expect(b64?.preview).toBe(expected);
    expect(await run(input, b64!.steps)).toBe(expected);

    expect(findEmbedded(input)).toEqual([]);

    const root = await autoDecode(input);
    expect(root.embedded).toBeUndefined();
    const chain = toChain(root);
    expect(chain).toHaveLength(2);
    expect(chain[1]?.format).toBe('Base64url');
    expect(chain[1]?.output).toBe(expected);
    expect(await run(input, chain[1]!.steps)).toBe(expected);

    const embeddedInput = `token=${input}`;
    const found = findEmbedded(embeddedInput);
    expect(found).toHaveLength(1);
    expect(found[0]?.format).toBe('Base64url');
    expect(found[0]?.offset).toBe(6);
    expect(found[0]?.length).toBe(20);
    expect(found[0]?.decoded).toBe(expected);
    expect(await run(embeddedInput, found[0]!.steps)).toBe(expected);
  });

  it('preserves standard Base64 detection and embedded scanning as a control', async () => {
    const input = 'SGVsbG8gd29ybGQhIFdoYXQ/';
    const expected = 'Hello world! What?';

    const candidates = await detect(input);
    const b64 = candidates.find((c) => c.id === 'from-base64');
    expect(b64).toBeDefined();
    expect(b64?.format).toBe('Base64');
    expect(await run(input, b64!.steps)).toBe(expected);

    const root = await autoDecode(input);
    expect(root.embedded).toBeUndefined();
    const chain = toChain(root);
    expect(chain).toHaveLength(2);
    expect(chain[1]?.output).toBe(expected);

    const embeddedInput = `token=${input}`;
    const found = findEmbedded(embeddedInput);
    expect(found).toHaveLength(1);
    expect(found[0]?.format).toBe('Base64');
    expect(found[0]?.offset).toBe(6);
    expect(found[0]?.length).toBe(24);
    expect(found[0]?.decoded).toBe(expected);
    expect(await run(embeddedInput, found[0]!.steps)).toBe(expected);
  });

  it('rejects mixed Standard and URL-safe Base64 alphabets across detect, autoDecode, and findEmbedded', async () => {
    for (const input of [
      'SGVsbG8gd29ybGQ+IFdoYXQ_',
      'SGVsbG8/IFdvcmxk-Q==',
      'SGVsbG8_IFdoYXQ/',
      'SGVsbG8-IFdoYXQ/',
      'SGk_IFdoYXQ/',
      'SGk-IFdoYXQ/',
    ]) {
      const candidates = await detect(input);
      expect(candidates.find((c) => c.id === 'from-base64'), input).toBeUndefined();
      expect(findEmbedded(input), input).toEqual([]);

      const root = await autoDecode(input);
      expect(root.embedded, input).toBeUndefined();
      const chain = toChain(root);
      expect(chain, input).toHaveLength(1);
      expect(chain[0]?.output, input).toBe(input);
    }

    for (const input of [
      'token=SGVsbG8gd29ybGQ+IFdoYXQ_',
      'token=SGVsbG8_IFdoYXQ/',
      'token=SGk_IFdoYXQ/',
      'x-SGk-IFdoYXQ/',
      'label-SGVsbG8gd29ybGQ+IFdoYXQ_',
      'x-SGVsbG8_IFdoYXQ/',
    ]) {
      expect(findEmbedded(input), input).toEqual([]);
    }
  });

  it('keeps embedded scanning linear on repetitive 64 KiB Base64-like inputs', () => {
    const hyphenated = 'AAAAAAAA-'.repeat(8192).slice(0, 64 * 1024);
    const mixed = 'AAAAAAAA+AAAAAAAA-'.repeat(4096).slice(0, 64 * 1024);

    expect(findEmbedded(hyphenated)).toEqual([]);
    expect(findEmbedded(mixed)).toEqual([]);
  });
});
