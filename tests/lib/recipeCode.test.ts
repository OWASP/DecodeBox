import { describe, expect, it } from 'vitest';
import { listOperations, type OperationDef, type RecipeStep } from '../../src/engine';
import { toSdkSnippet, toSdkSteps } from '../../src/lib/recipeCode';

let cached: OperationDef[] | null = null;
async function ops(): Promise<OperationDef[]> {
  cached ??= await listOperations();
  return cached;
}

async function makeSteps(...opIds: string[]): Promise<RecipeStep[]> {
  const all = await ops();
  return opIds.map((opId, index) => {
    const definition = all.find((op) => op.id === opId);
    if (!definition) throw new Error(`Unknown operation '${opId}'`);
    return {
      uid: `step-${index}`,
      opId,
      args: definition.args.map((arg) => ({ ...arg })),
      disabled: false,
    };
  });
}

describe('toSdkSteps', () => {
  it('strips UI metadata and omits arguments still at their default values', async () => {
    const all = await ops();
    const recipe = await makeSteps('url-decode', 'from-base64');

    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'url-decode' },
      { opId: 'from-base64' },
    ]);
  });

  it('folds toggleString arguments into { value, format } when format changes', async () => {
    const all = await ops();
    const recipe = await makeSteps('xor');
    const keyArg = recipe[0]!.args.find((a) => a.name === 'Key')!;
    keyArg.value = '41';
    keyArg.toggleValue = 'UTF-8';

    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'xor', args: { Key: { value: '41', format: 'UTF-8' } } },
    ]);
  });

  it('preserves format-only toggleString changes even when value stays at default', async () => {
    const all = await ops();
    const recipe = await makeSteps('xor');
    const keyArg = recipe[0]!.args.find((a) => a.name === 'Key')!;
    // Leave value at default "", change only the format toggle from Hex -> UTF-8.
    keyArg.toggleValue = 'UTF-8';

    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'xor', args: { Key: { value: '', format: 'UTF-8' } } },
    ]);
  });

  it('emits plain value when toggleString value changes but format stays at default', async () => {
    const all = await ops();
    const recipe = await makeSteps('xor');
    const keyArg = recipe[0]!.args.find((a) => a.name === 'Key')!;
    keyArg.value = '41';

    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'xor', args: { Key: '41' } },
    ]);
  });

  it('ignores stale toggleValue metadata on non-toggleString arguments', async () => {
    const all = await ops();
    const recipe = await makeSteps('to-base');
    const radixArg = recipe[0]!.args.find((a) => a.name === 'Radix')!;
    radixArg.value = 16;
    radixArg.toggleValue = 'Hex';

    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'to-base', args: { Radix: 16 } },
    ]);
  });

  it('includes disabled: true only on disabled steps', async () => {
    const all = await ops();
    const recipe = await makeSteps('url-decode', 'reverse', 'from-base64');
    recipe[1]!.disabled = true;

    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'url-decode' },
      { opId: 'reverse', disabled: true },
      { opId: 'from-base64' },
    ]);
  });

  it('omits hidden conditional (visibleWhen) arguments and includes visible ones', async () => {
    const all = await ops();
    const recipe = await makeSteps('strings');
    const encodingArg = recipe[0]!.args.find((a) => a.name === 'Encoding')!;
    const alignArg = recipe[0]!.args.find((a) => a.name === 'Byte Alignment')!;

    // Modify conditional argument while Encoding is still ASCII (hidden).
    alignArg.value = 'Odd';
    expect(toSdkSteps(recipe, all)).toEqual([{ opId: 'strings' }]);

    // Switch Encoding to UTF-16LE so Byte Alignment becomes visible.
    encodingArg.value = 'UTF-16LE';
    expect(toSdkSteps(recipe, all)).toEqual([
      { opId: 'strings', args: { Encoding: 'UTF-16LE', 'Byte Alignment': 'Odd' } },
    ]);

    // Switching back to ASCII hides Byte Alignment again even though its value stayed "Odd".
    encodingArg.value = 'ASCII';
    expect(toSdkSteps(recipe, all)).toEqual([{ opId: 'strings' }]);
  });

  it('clears sensitive arguments listed in remove while preserving changed key formats', async () => {
    const all = await ops();
    const recipe = await makeSteps('aes-decrypt', 'xor');
    const aesKey = recipe[0]!.args.find((a) => a.name === 'Key')!;
    const aesIv = recipe[0]!.args.find((a) => a.name === 'IV')!;
    aesKey.value = '00112233445566778899aabbccddeeff';
    aesIv.value = 'aabbccdd';

    const xorKey = recipe[1]!.args.find((a) => a.name === 'Key')!;
    xorKey.value = 'synthetic-secret';
    xorKey.toggleValue = 'UTF-8';

    const remove = new Map([
      [recipe[0]!.uid, new Set(['Key'])],
      [recipe[1]!.uid, new Set(['Key'])],
    ]);

    expect(toSdkSteps(recipe, all, remove)).toEqual([
      { opId: 'aes-decrypt', args: { IV: 'aabbccdd' } },
      { opId: 'xor', args: { Key: { value: '', format: 'UTF-8' } } },
    ]);

    const snippet = toSdkSnippet(recipe, all, { remove });
    expect(snippet).not.toContain('00112233445566778899aabbccddeeff');
    expect(snippet).not.toContain('synthetic-secret');
    expect(snippet).toContain('"format": "UTF-8"');
  });
});

describe('toSdkSnippet', () => {
  it('always emits JavaScript ESM with DecodeBox.bake even for 0 or 1 steps', async () => {
    const all = await ops();

    const emptySnippet = toSdkSnippet([], all);
    expect(emptySnippet).toContain('import DecodeBox from "./sdk/decodebox.mjs";');
    expect(emptySnippet).toContain('const steps = [];');
    expect(emptySnippet).toContain('const input = "";');
    expect(emptySnippet).toContain('new Uint8Array(');
    expect(emptySnippet).toContain('await DecodeBox.bake(input, steps);');

    const single = await makeSteps('from-base64');
    const singleSnippet = toSdkSnippet(single, all);
    expect(singleSnippet).toContain('await DecodeBox.bake(input, steps);');
    expect(singleSnippet).not.toContain('executeOperation');
    expect(singleSnippet).toContain('"opId": "from-base64"');
  });

  it('safely escapes quotes, backslashes, newlines, template syntax, and line separators', async () => {
    const all = await ops();
    const recipe = await makeSteps('find-replace');
    const findArg = recipe[0]!.args.find((a) => a.name === 'Find')!;
    const replaceArg = recipe[0]!.args.find((a) => a.name === 'Replace')!;
    const tricky = 'a"b\'c\\d\ne\tf${x}\u0000\u2028\u2029';
    findArg.value = tricky;
    replaceArg.value = '</script>';

    const snippet = toSdkSnippet(recipe, all);
    expect(snippet).not.toContain('\u2028');
    expect(snippet).not.toContain('\u2029');
    expect(snippet).toContain('\\u2028');
    expect(snippet).toContain('\\u2029');

    const match = snippet.match(/const steps = ([\s\S]*?);\n\n/);
    expect(match).not.toBeNull();
    const parsed = JSON.parse(match![1]!) as unknown[];
    expect(parsed).toEqual([
      { opId: 'find-replace', args: { Find: tricky, Replace: '</script>' } },
    ]);
  });

  it('adds a sanitized workbench encoding note only for non-UTF-8 encodings', async () => {
    const all = await ops();
    const recipe = await makeSteps('from-base64');

    const utf8Snippet = toSdkSnippet(recipe, all, { inputEncoding: 'UTF-8' });
    expect(utf8Snippet).not.toContain('Workbench input encoding');

    const rawSnippet = toSdkSnippet(recipe, all, { inputEncoding: 'Raw bytes' });
    expect(rawSnippet).toContain('// Workbench input encoding: Raw bytes');

    const injectedSnippet = toSdkSnippet(recipe, all, {
      inputEncoding: 'Raw bytes\nconsole.log("injected")',
    });
    expect(injectedSnippet).not.toContain('\nconsole.log("injected")');
  });
});

