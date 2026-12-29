import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bake, listOperations, type OperationDef, type RecipeStep } from '../../src/engine';
import { decodeShare, encodeShare, reviewShare, MAX_SHARE_BYTES, ShareTooLargeError } from '../../src/lib/share';
import { checkText, fromText, toText } from '../../src/lib/recipeText';
import { loadRecipes } from '../../src/lib/recipes';

let cached: OperationDef[] | null = null;
async function ops(): Promise<OperationDef[]> {
  cached ??= await listOperations();
  return cached;
}

async function steps(...opIds: string[]): Promise<RecipeStep[]> {
  const all = await ops();
  return opIds.map((opId, i) => {
    const definition = all.find((o) => o.id === opId);
    if (!definition) throw new Error(`Unknown operation '${opId}'`);
    return {
      uid: `s${i}`,
      opId,
      args: definition.args.map((a) => ({ ...a })),
      disabled: false,
    };
  });
}

function toFragment(bytes: Buffer): string {
  return bytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('share links', () => {
  it('only flags populated confidential arguments that would be shared', async () => {
    const all = await ops();
    const recipe = await steps('rsa-encrypt', 'rsa-decrypt', 'derive-evp-key', 'aes-decrypt');
    const verifiers = await steps('argon2-compare', 'bcrypt-compare');
    for (const step of verifiers) step.args[0]!.value = 'fixture';
    expect(reviewShare(verifiers, all).size).toBe(2);
    expect(reviewShare([], all).size).toBe(0);
    expect(reviewShare(recipe, all).size).toBe(0);
    recipe[0]!.args[0]!.value = 'public';
    recipe[1]!.args[0]!.value = 'private';
    recipe[2]!.args[0]!.value = '  ';
    recipe[3]!.args = [];
    expect(reviewShare(recipe, all)).toEqual(new Map([
      ['s1', new Set(['Key'])],
      ['s2', new Set(['Passphrase'])],
    ]));
  });

  it('clears every shared copy of a key across AES and arithmetic steps', async () => {
    const all = await ops();
    const recipe = await steps('aes-decrypt', 'add', 'and', 'or', 'sub');
    expect(reviewShare(recipe, all).size).toBe(0);

    const key = '0123456789abcdef'.repeat(2);
    for (const step of recipe) step.args[0]!.value = key;
    recipe[0]!.args[1]!.value = 'abcd';
    recipe[2]!.disabled = true;
    recipe[2]!.args[0]!.toggleValue = 'UTF-8';
    const original = structuredClone(recipe);

    const review = reviewShare(recipe, all);
    const link = await encodeShare(recipe, all, undefined, review);
    const payload = inflateRawSync(Buffer.from(link.slice('#s='.length), 'base64url'));
    expect(payload.includes(key)).toBe(false);
    expect(review).toEqual(new Map(recipe.map(({ uid }) => [uid, new Set(['Key'])])));

    const restored = await decodeShare(link, all);
    expect(restored?.steps).toMatchObject(recipe.map(({ opId, disabled, args }) => ({
      opId,
      disabled,
      args: args.map(({ name, value, toggleValue }) => ({
        name,
        value: name === 'Key' ? '' : value,
        toggleValue,
      })),
    })));
    expect(recipe).toEqual(original);
  });

  it('combines identifier-only findings and restores only the other settings', async () => {
    const all = await ops();
    const recipe = await steps('aes-decrypt', 'aes-decrypt', 'find-replace', 'rot13');
    const first = recipe[0]!;
    first.disabled = true;
    first.args[0]!.value = 'demo-λ<&';
    first.args[0]!.toggleValue = 'UTF-8';
    first.args[1]!.value = 'abcd';
    first.args[3]!.value = false;
    recipe[2]!.args.find((arg) => arg.name === 'Replace')!.value = 'fixture';
    recipe[3]!.args[3]!.value = 0;
    const original = structuredClone(recipe);
    const pattern = { stepId: 's2', argumentId: 'Replace' };
    const findings = reviewShare(recipe, all, [
      pattern, pattern, { stepId: 's0', argumentId: 'Key' },
    ]);
    expect(findings).toEqual(new Map([
      ['s0', new Set(['Key'])],
      ['s2', new Set(['Replace'])],
    ]));
    const link = await encodeShare(recipe, all, 'input', findings);
    const restored = await decodeShare(link, all);
    expect(restored?.input).toBe('input');
    expect(restored?.steps.map((step) => step.opId)).toEqual(recipe.map((step) => step.opId));
    expect(restored?.steps[0]?.disabled).toBe(true);
    expect(restored?.steps[0]?.args.map((arg) => arg.value)).toEqual(['', 'abcd', 'AES-GCM', false]);
    expect(restored?.steps[0]?.args[0]?.toggleValue).toBe('UTF-8');
    expect(restored?.steps[2]?.args.find((arg) => arg.name === 'Replace')?.value).toBe('');
    expect(restored?.steps[3]?.args[3]?.value).toBe(0);
    expect(recipe).toEqual(original);
  });

  it('clears pattern matches even with a nonempty default and drops invalid formats', async () => {
    const all = await ops();
    const recipe = await steps('find-replace', 'aes-decrypt', 'jwt-sign');
    const find = recipe[0]!;
    find.args[0]!.value = 'fixture';
    find.args[1]!.value = 'fixture';
    const patterns = ['Find', 'Replace'].map((argumentId) => ({ stepId: find.uid, argumentId }));
    expect(reviewShare([find], all, patterns).get(find.uid)).toEqual(new Set(['Find', 'Replace']));
    const jwt = recipe[2]!;
    jwt.args.find((arg) => arg.name === 'Header')!.value = 'fixture';
    patterns.push({ stepId: jwt.uid, argumentId: 'Header' });
    const key = recipe[1]!.args[0]!;
    key.value = key.toggleValue = 'fixture';
    const link = await encodeShare(recipe, all, undefined, reviewShare(recipe, all, patterns));
    const restored = await decodeShare(link, all);
    expect(restored?.steps[1]?.args[0]?.toggleValue).toBe('Hex');
    expect(restored?.steps[2]?.args.find((arg) => arg.name === 'Header')).toMatchObject({
      value: '', hint: 'Removed from shared copy',
    });
  });

  it('round-trips a recipe', async () => {
    const all = await ops();
    const original = await steps('from-base64', 'gunzip', 'json-beautify');

    const fragment = await encodeShare(original, all);
    const restored = await decodeShare(fragment, all);

    expect(restored?.steps.map((s) => s.opId)).toEqual([
      'from-base64',
      'gunzip',
      'json-beautify',
    ]);
    expect(restored?.input).toBeUndefined();
  });

  it('carries changed arguments and disabled steps', async () => {
    const all = await ops();
    const original = await steps('to-hex', 'rot13');
    original[0]!.args[0]!.value = 'Comma';
    original[1]!.disabled = true;

    const restored = await decodeShare(await encodeShare(original, all), all);

    expect(restored?.steps[0]?.args[0]?.value).toBe('Comma');
    expect(restored?.steps[1]?.disabled).toBe(true);
  });

  it('omits the input unless it is explicitly included', async () => {
    const all = await ops();
    const recipe = await steps('from-base64');

    expect((await decodeShare(await encodeShare(recipe, all), all))?.input).toBeUndefined();

    const withInput = await decodeShare(await encodeShare(recipe, all, 'secret payload'), all);
    expect(withInput?.input).toBe('secret payload');
  });

  it('compresses well enough to stay linkable', async () => {
    const all = await ops();
    const long = await steps(
      'from-base64',
      'gunzip',
      'json-beautify',
      'to-hex',
      'from-hex',
      'rot13',
      'to-base32',
      'from-base32',
    );
    const fragment = await encodeShare(long, all);
    expect(fragment.length).toBeLessThan(220);
  });

  it('treats a malformed link as data, not as a crash', async () => {
    const all = await ops();
    expect(await decodeShare('#s=not-valid-base64!!!', all)).toBeNull();
    expect(await decodeShare('#s=', all)).toBeNull();
    expect(await decodeShare('#nothing', all)).toBeNull();
    expect(await decodeShare('', all)).toBeNull();
  });

  it('refuses a decompression bomb instead of allocating it', async () => {
    const all = await ops();
    const bomb = JSON.stringify({ v: 1, s: [], i: 'A'.repeat(64 * 1024 * 1024) });
    const fragment = '#s=' + toFragment(deflateRawSync(Buffer.from(bomb), { level: 9 }));

    expect(fragment.length).toBeLessThan(200_000);
    expect(await decodeShare(fragment, all)).toBeNull();
  });

  it('refuses an argument value that is not the primitive it claims to be', async () => {
    const all = await ops();
    const hostile = { v: 1, s: [{ op: 'to-base64', args: { Alphabet: { nested: [1, 2] } } }] };
    const fragment = '#s=' + toFragment(deflateRawSync(Buffer.from(JSON.stringify(hostile))));

    const restored = await decodeShare(fragment, all);
    expect(restored?.steps).toHaveLength(1);
    for (const arg of restored?.steps[0]?.args ?? []) {
      expect(['string', 'number', 'boolean']).toContain(typeof arg.value);
    }
  });

  it('drops operations this build does not have rather than failing entirely', async () => {
    const all = await ops();
    const fragment = await encodeShare(
      [
        ...(await steps('from-base64')),
        { uid: 'x', opId: 'operation-from-the-future', args: [], disabled: false },
      ],
      all,
    );
    const restored = await decodeShare(fragment, all);
    expect(restored?.steps.map((s) => s.opId)).toEqual(['from-base64']);
    expect(restored?.skipped).toEqual(['operation-from-the-future']);
  });

  it('reports every skipped step and keeps the input and supported steps', async () => {
    const payload = { v: 1, s: [{ op: 'nope' }, { op: 'to-hex' }, { op: 'nada' }, { op: 'nope' }, null], i: 'Hello' };
    const fragment = '#s=' + toFragment(deflateRawSync(JSON.stringify(payload)));

    const restored = await decodeShare(fragment, await ops());
    expect(restored?.skipped).toEqual(['nope', 'nada', 'nope', '?']);
    expect(restored?.steps.map((s) => s.opId)).toEqual(['to-hex']);
    expect(restored?.input).toBe('Hello');
  });
});

describe('share size limit', () => {
  // Bytes the payload takes besides the input itself: no steps, an empty "i".
  const overhead = Buffer.byteLength(JSON.stringify({ v: 1, s: [], i: '' }));
  const room = MAX_SHARE_BYTES - overhead;

  it('round-trips a payload of exactly the limit and rejects one byte more', async () => {
    const all = await ops();
    const fits = 'x'.repeat(room);

    const restored = await decodeShare(await encodeShare([], all, fits), all);
    expect(restored?.input).toBe(fits);
    await expect(encodeShare([], all, `${fits}x`)).rejects.toThrow(ShareTooLargeError);
  });

  it('reproduces issue #94: a to-hex recipe at 524,252 and 524,253 characters', async () => {
    const all = await ops();
    const recipe = await steps('to-hex');
    const fits = 'x'.repeat(524_252);

    const restored = await decodeShare(await encodeShare(recipe, all, fits), all);
    expect(restored?.steps.map((s) => s.opId)).toEqual(['to-hex']);
    expect(restored?.input).toBe(fits);

    await expect(encodeShare(recipe, all, 'x'.repeat(524_253))).rejects.toThrow(
      ShareTooLargeError,
    );

    // The oversized link opened empty before the fix.
    const oversized = JSON.stringify({ v: 1, s: [{ op: 'to-hex' }], i: 'x'.repeat(524_253) });
    const fragment = '#s=' + toFragment(deflateRawSync(Buffer.from(oversized)));
    expect(await decodeShare(fragment, all)).toBeNull();
  });

  it('counts UTF-8 bytes, not characters', async () => {
    const all = await ops();
    // 'é' is two bytes, so this is about half the limit in characters.
    const fits = 'é'.repeat(Math.floor(room / 2)) + 'x'.repeat(room % 2);

    const restored = await decodeShare(await encodeShare([], all, fits), all);
    expect(restored?.input).toBe(fits);
    await expect(encodeShare([], all, `${fits}é`)).rejects.toThrow(ShareTooLargeError);
  });

  it('still shares the recipe alone, unless the recipe is itself too large', async () => {
    const all = await ops();
    const recipe = await steps('to-hex');
    const restored = await decodeShare(await encodeShare(recipe, all), all);
    expect(restored?.steps.map((s) => s.opId)).toEqual(['to-hex']);

    const huge = recipe.map((step) => ({
      ...step,
      args: step.args.map((a) => ({ ...a, value: 'x'.repeat(MAX_SHARE_BYTES) })),
    }));
    await expect(encodeShare(huge, all)).rejects.toThrow(ShareTooLargeError);
  });
});

describe('recipe as text', () => {
  it('round-trips through the text form', async () => {
    const all = await ops();
    const original = await steps('from-base64', 'gunzip');
    const parsed = fromText(toText(original, all), all);

    expect(parsed.error).toBeUndefined();
    expect(parsed.steps?.map((s) => s.opId)).toEqual(['from-base64', 'gunzip']);
  });

  it('writes out only arguments that differ from the default', async () => {
    const all = await ops();
    const recipe = await steps('to-hex');
    expect(toText(recipe, all)).not.toContain('Delimiter');

    recipe[0]!.args[0]!.value = 'Comma';
    expect(toText(recipe, all)).toContain('Comma');
  });

  it('explains what is wrong instead of throwing', async () => {
    const all = await ops();
    expect(fromText('{ not json', all).error).toBeTruthy();
    expect(fromText('{"op":"from-hex"}', all).error).toContain('array');
    expect(fromText('[{"op":"nope"}]', all).error).toContain('nope');
    expect(fromText('[{"nope":1}]', all).error).toContain('"op"');
    expect(fromText('[{"op":"to-hex","args":{"Nope":1}}]', all).error).toContain('Nope');
  });

  it('keeps a chosen format switch through the text form', async () => {
    const all = await ops();
    const recipe = await steps('salsa20');
    const key = recipe[0]!.args.find((a) => a.name === 'Key')!;
    expect(key.toggleValue).toBe('Hex');
    key.toggleValue = 'Base64';
    key.value = 'c2VjcmV0';

    const text = toText(recipe, all);
    expect(JSON.parse(text)[0].toggles).toEqual({ Key: 'Base64' });

    const back = fromText(text, all).steps![0]!.args.find((a) => a.name === 'Key')!;
    expect(back.toggleValue).toBe('Base64');
    expect(back.value).toBe('c2VjcmV0');
  });

  it('writes no toggles for a format switch left at its default', async () => {
    const all = await ops();
    expect(JSON.parse(toText(await steps('salsa20'), all))[0].toggles).toBeUndefined();
  });

  it('falls back to the default format for one the argument does not offer', async () => {
    const all = await ops();
    const text = JSON.stringify([{ op: 'salsa20', toggles: { Key: 'Klingon' } }]);
    const key = fromText(text, all).steps![0]!.args.find((a) => a.name === 'Key')!;
    expect(key.toggleValue).toBe('Hex');
  });

  it.each([
    ['[{"op":"salsa20","toggles":[]}]', '"toggles" must be an object'],
    ['[{"op":"to-hex","args":[]}]', '"args" must be an object'],
    ['[[]]', 'not an object'],
    ['[{"op":"to-hex","disabled":"true"}]', '"disabled" must be true or false'],
    ['[{"op":"salsa20","toggles":{"Key":"InvalidFormat"}}]', 'format of "Key"'],
    ['[{"op":"to-hex","args":{"Delimiter":"Nope"}}]', 'must be one of Space, None, Comma'],
    ['[{"op":"to-hex","args":{"Delimiter":null}}]', '"Delimiter" must be one of'],
    ['[{"op":"to-hex","disable":true}]', 'unknown property "disable"'],
  ])('tells the editor what is wrong with %s', async (text, message) => {
    expect(checkText(text, await ops(), []).error).toContain(message);
  });

  it('accepts a setting the step already holds, so it does not block other edits', async () => {
    const all = await ops();
    const before = await steps('salsa20');
    before[0]!.args.find((a) => a.name === 'Key')!.toggleValue = 'Klingon';

    const parsed = fromText(toText(before, all), all, before, { strict: true });
    expect(parsed.error).toBeUndefined();
    expect(parsed.steps![0]!.args.find((a) => a.name === 'Key')!.toggleValue).toBe('Klingon');
  });

  it('preserves an unused format from a share link only while it stays unchanged', async () => {
    const all = await ops();
    const original = await steps('to-hex');
    original[0]!.args.find((a) => a.name === 'Delimiter')!.toggleValue = 'Legacy';
    const shared = await decodeShare(await encodeShare(original, all), all);
    const before = shared!.steps;
    const text = toText([...before, ...(await steps('from-hex'))], all);
    const parsed = fromText(text, all, before, { strict: true });
    expect(parsed.steps?.[0]).toEqual(before[0]);
    expect(parsed.steps?.[1]?.opId).toBe('from-hex');
    expect(parsed.warning).toContain('"Delimiter"');
    expect(parsed.warning).not.toContain('Legacy');
    expect(fromText(text, all, [], { strict: true }).error).toContain('no format');
    expect(fromText(text.replace('Legacy', 'Other'), all, before, { strict: true }).error)
      .toContain('no format');
  });

  it('warns about an existing unsupported option until it is corrected', async () => {
    const all = await ops();
    const before = await steps('to-hex');
    before[0]!.args.find((a) => a.name === 'Delimiter')!.value = 'Old';
    const text = toText(before, all);
    const parsed = fromText(text, all, before, { strict: true });
    expect(parsed.steps).toEqual(before);
    expect(parsed.warning).toContain('"Delimiter"');
    expect(parsed.warning).not.toContain('Old');
    const fixed = fromText(text.replace('Old', 'Comma'), all, before, { strict: true });
    expect(fixed.error).toBeUndefined();
    expect(fixed.warning).toBeUndefined();
    expect(fromText(text.replace('Old', 'Other'), all, before, { strict: true }).error)
      .toContain('must be one of');
  });

  it('rejects toggles for an unknown argument or one with no format switch', async () => {
    const all = await ops();
    expect(fromText('[{"op":"salsa20","toggles":{"Nope":"Hex"}}]', all).error).toContain('Nope');
    expect(fromText('[{"op":"to-hex","toggles":{"Delimiter":"Hex"}}]', all).error).toContain(
      'Delimiter',
    );
    expect(fromText('[{"op":"to-hex","toggles":[]}]', all).error).toContain('toggles');
    expect(fromText('[{"op":"to-hex","toggles":"x"}]', all).error).toContain('toggles');
  });

  it('keeps the uid of a step whose position and operation are unchanged', async () => {
    const all = await ops();
    const before = await steps('to-hex', 'gunzip');
    const text = JSON.stringify([{ op: 'to-hex', args: { Delimiter: 'Comma' } }, { op: 'from-hex' }]);

    const after = fromText(text, all, before).steps!;
    expect(after[0]!.uid).toBe(before[0]!.uid);
    expect(after[1]!.uid).not.toBe(before[1]!.uid);
    expect(fromText(text, all).steps![0]!.uid).not.toBe(before[0]!.uid);
  });

  it('treats empty text as an empty recipe', async () => {
    const all = await ops();
    expect(fromText('   ', all)).toEqual({ steps: [] });
  });
});

describe('stored recipes', () => {
  const KEY = 'decodebox-recipes';

  function store(value: unknown): void {
    globalThis.localStorage.setItem(KEY, JSON.stringify(value));
  }

  beforeEach(() => {
    const map = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads back a well-formed recipe', () => {
    store([
      {
        id: 'r1',
        name: 'hex it',
        savedAt: 1,
        steps: [{ uid: 'u1', opId: 'to-hex', args: [{ name: 'Delimiter', type: 'option', value: 'Space' }], disabled: false }],
      },
    ]);
    const [recipe] = loadRecipes();
    expect(recipe?.name).toBe('hex it');
    expect(recipe?.steps[0]?.args[0]?.value).toBe('Space');
  });

  it('drops a recipe whose step arguments are not a list', () => {
    store([{ id: 'r1', name: 'malformed', savedAt: 1, steps: [{ opId: 'to-hex', args: { not: 'a list' } }] }]);
    expect(loadRecipes()).toEqual([]);
  });

  it('drops a recipe whole rather than loading part of it', () => {
    store([
      {
        id: 'r1',
        name: 'half readable',
        savedAt: 1,
        steps: [
          { uid: 'u1', opId: 'to-hex', args: [], disabled: false },
          { uid: 'u2', opId: 'to-base64', args: [{ noName: true }], disabled: false },
        ],
      },
    ]);
    expect(loadRecipes()).toEqual([]);
  });

  it('refuses an argument value that is not the primitive it claims to be', () => {
    store([
      {
        id: 'r1',
        name: 'nested',
        savedAt: 1,
        steps: [{ uid: 'u1', opId: 'to-base64', args: [{ name: 'Alphabet', type: 'string', value: { nested: [1] } }], disabled: false }],
      },
    ]);
    const value = loadRecipes()[0]?.steps[0]?.args[0]?.value;
    expect(['string', 'number', 'boolean']).toContain(typeof value);
  });

  it('survives storage that is not JSON at all', () => {
    globalThis.localStorage.setItem(KEY, 'not json {');
    expect(loadRecipes()).toEqual([]);
    store({ not: 'an array' });
    expect(loadRecipes()).toEqual([]);
  });
});

describe('imported argument validation', () => {
  const fragmentFor = (op: string, args: Record<string, unknown>) =>
    '#s=' + deflateRawSync(JSON.stringify({ v: 1, s: [{ op, args }], i: 'AB' })).toString('base64url');

  const importers = {
    decodeShare: async (op: string, args: Record<string, unknown>) =>
      (await decodeShare(fragmentFor(op, args), await ops()))!.steps,
    fromText: async (op: string, args: Record<string, unknown>) =>
      fromText(JSON.stringify([{ op, args }]), await ops()).steps!,
  };

  describe.each(Object.entries(importers))('%s', (_name, load) => {
    const valueOf = async (name: string, candidate: unknown) =>
      (await load('to-hex', { [name]: candidate }))[0]!.args.find((a) => a.name === name)?.value;

    it.each(['abc', '8', true, null, -1, 1025])('defaults Bytes per line for %j', async (bad) => {
      expect(await valueOf('Bytes per line', bad)).toBe(0);
    });

    it.each([0, 8, 1024])('keeps Bytes per line %j', async (good) => {
      expect(await valueOf('Bytes per line', good)).toBe(good);
    });

    it.each(['nope', 5, false])('defaults Delimiter for %j', async (bad) => {
      expect(await valueOf('Delimiter', bad)).toBe('Space');
    });

    it('keeps a listed Delimiter', async () => {
      expect(await valueOf('Delimiter', 'Colon')).toBe('Colon');
    });

    it('outputs 41 42 for the reproduction in #102', async () => {
      const restored = await load('to-hex', { 'Bytes per line': 'abc' });
      const result = await bake('AB', { id: 'r', name: 'r', steps: restored });
      expect(result.output).toBe('41 42');
    });
  });
});

it.each([undefined, 'unknown', 42])('ignores missing or invalid shared encoding %s', async (e) => {
  const payload = { v: 1, s: [], i: 'Hello', e };
  const fragment = '#s=' + toFragment(deflateRawSync(JSON.stringify(payload)));
  const restored = await decodeShare(fragment, await ops());
  expect(restored?.input).toBe('Hello');
  expect(restored?.inputEncoding).toBeUndefined();
});
