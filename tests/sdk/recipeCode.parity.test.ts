import { describe, expect, it } from 'vitest';
import {
  bake as workbenchBake,
  encodeInput,
  listOperations,
  type OperationDef,
  type RecipeStep,
} from '../../src/engine';
import { toSdkSnippet, toSdkSteps } from '../../src/lib/recipeCode';
import sdk from '../../src/sdk/index';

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
      uid: `parity-${index}`,
      opId,
      args: definition.args.map((arg) => ({ ...arg })),
      disabled: false,
    };
  });
}

function parseStepsFromSnippet(snippet: string) {
  const match = snippet.match(/const steps = ([\s\S]*?);\n\n/);
  if (!match) throw new Error('Could not extract steps array from generated snippet.');
  return JSON.parse(match[1]!) as ReturnType<typeof toSdkSteps>;
}

describe('recipeCode workbench-to-SDK parity', () => {
  it('replays url-decode -> from-base64 -> xor (UTF-8 key) byte-for-byte', async () => {
    const all = await ops();
    const recipe = await makeSteps('url-decode', 'from-base64', 'xor');
    const keyArg = recipe[2]!.args.find((a) => a.name === 'Key')!;
    keyArg.value = '41';
    keyArg.toggleValue = 'UTF-8';

    const input = 'SGVsbG8%3D';
    const wb = await workbenchBake(input, { id: 'wb', name: 'wb', steps: recipe });
    const generated = parseStepsFromSnippet(toSdkSnippet(recipe, all));
    const sdkResult = await sdk.bake(input, generated);

    expect(wb.error).toBeUndefined();
    expect(sdkResult.error).toBeUndefined();
    expect(sdkResult.output).toBe(wb.output);
    expect(sdkResult.output).toBe('|TX][');
    expect(sdkResult.byteLength).toBe(wb.byteLength);
  });

  it('replays format-only toggleString changes identically', async () => {
    const all = await ops();
    const recipe = await makeSteps('xor');
    const keyArg = recipe[0]!.args.find((a) => a.name === 'Key')!;
    keyArg.toggleValue = 'UTF-8';

    const input = 'Hello';
    const wb = await workbenchBake(input, { id: 'wb', name: 'wb', steps: recipe });
    const sdkResult = await sdk.bake(input, toSdkSteps(recipe, all));

    expect(sdkResult.error).toEqual(wb.error);
    expect(sdkResult.output).toBe(wb.output);
  });

  it('replays recipes with disabled steps identically', async () => {
    const all = await ops();
    const recipe = await makeSteps('from-base64', 'reverse', 'to-hex');
    recipe[1]!.disabled = true;

    const input = 'SGVsbG8=';
    const wb = await workbenchBake(input, { id: 'wb', name: 'wb', steps: recipe });
    const generated = parseStepsFromSnippet(toSdkSnippet(recipe, all));
    const sdkResult = await sdk.bake(input, generated);

    expect(sdkResult.error).toBeUndefined();
    expect(sdkResult.output).toBe(wb.output);
    expect(sdkResult.output).toBe('48 65 6c 6c 6f');
  });

  it('replays conditional (visibleWhen) arguments identically in both hidden and visible states', async () => {
    const all = await ops();
    const recipe = await makeSteps('strings');
    const encodingArg = recipe[0]!.args.find((a) => a.name === 'Encoding')!;
    const alignArg = recipe[0]!.args.find((a) => a.name === 'Byte Alignment')!;

    // UTF-16LE bytes for "Test" shifted by 1 leading byte so Odd alignment extracts it.
    const raw = new Uint8Array([0x00, 0x54, 0x00, 0x65, 0x00, 0x73, 0x00, 0x74, 0x00]);
    const rawString = String.fromCharCode(...raw);

    encodingArg.value = 'UTF-16LE';
    alignArg.value = 'Odd';
    const wbVisible = await workbenchBake(
      encodeInput(rawString, 'Raw bytes'),
      { id: 'wb', name: 'wb', steps: recipe },
    );
    const sdkVisible = await sdk.bake(raw, parseStepsFromSnippet(toSdkSnippet(recipe, all)));
    expect(sdkVisible.error).toBeUndefined();
    expect(sdkVisible.output).toBe(wbVisible.output);

    // Switch back to ASCII: Byte Alignment is hidden and omitted, output still matches.
    encodingArg.value = 'ASCII';
    const asciiInput = 'xxHelloWorldyy';
    const wbHidden = await workbenchBake(asciiInput, { id: 'wb', name: 'wb', steps: recipe });
    const sdkHidden = await sdk.bake(asciiInput, parseStepsFromSnippet(toSdkSnippet(recipe, all)));
    expect(sdkHidden.error).toBeUndefined();
    expect(sdkHidden.output).toBe(wbHidden.output);
  });

  it('replays escaped special characters in arguments identically', async () => {
    const all = await ops();
    const recipe = await makeSteps('find-replace');
    const findArg = recipe[0]!.args.find((a) => a.name === 'Find')!;
    const replaceArg = recipe[0]!.args.find((a) => a.name === 'Replace')!;
    findArg.value = 'a"b\\c\nd';
    replaceArg.value = '${ok}\t!';

    const input = 'prefix a"b\\c\nd suffix';
    const wb = await workbenchBake(input, { id: 'wb', name: 'wb', steps: recipe });
    const generated = parseStepsFromSnippet(toSdkSnippet(recipe, all));
    const sdkResult = await sdk.bake(input, generated);

    expect(sdkResult.error).toBeUndefined();
    expect(sdkResult.output).toBe(wb.output);
    expect(sdkResult.output).toBe('prefix ${ok}\t! suffix');
  });

  it('replays exact binary bytes via Uint8Array identically to Raw bytes workbench input', async () => {
    const all = await ops();
    const recipe = await makeSteps('to-hex');
    const bytes = new Uint8Array([0x00, 0xff, 0x80, 0x41, 0x7f]);
    const rawText = String.fromCharCode(...bytes);

    const wb = await workbenchBake(
      encodeInput(rawText, 'Raw bytes'),
      { id: 'wb', name: 'wb', steps: recipe },
    );
    const sdkResult = await sdk.bake(bytes, parseStepsFromSnippet(toSdkSnippet(recipe, all)));

    expect(sdkResult.error).toBeUndefined();
    expect(sdkResult.output).toBe(wb.output);
    expect(sdkResult.output).toBe('00 ff 80 41 7f');
  });
});

