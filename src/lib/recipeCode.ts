import type { OperationArg, OperationDef, RecipeStep } from '../engine';
import type { Arguments, Step } from '../sdk';

export interface SdkSnippetOptions {
  /** Import specifier for the DecodeBox ESM SDK. Defaults to `"./sdk/decodebox.mjs"`. */
  importPath?: string;
  /** Active workbench input encoding (e.g. `"UTF-8"`, `"Raw bytes"`). */
  inputEncoding?: string;
  /** Sensitive argument names per step UID whose values should be cleared before export. */
  remove?: ReadonlyMap<string, ReadonlySet<string>>;
}

const DEFAULT_IMPORT_PATH = './sdk/decodebox.mjs';

export function isArgVisible(
  definitionArg: OperationArg,
  stepArgs: readonly OperationArg[],
  definitionArgs: readonly OperationArg[],
): boolean {
  const condition = definitionArg.visibleWhen;
  if (!condition) return true;
  const controller =
    stepArgs.find((arg) => arg.name === condition.name) ??
    definitionArgs.find((arg) => arg.name === condition.name);
  return controller?.value === condition.value;
}

function serializeJsValue(value: unknown, indent = 0): string {
  return JSON.stringify(value, null, indent)
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function sanitizeComment(value: string): string {
  return value.replace(/[\r\n\u2028\u2029]+/g, ' ').trim();
}

/**
 * Convert workbench recipe steps into minimal, SDK-compatible {@link Step} objects.
 *
 * Strips UI-only metadata (`uid`), omits untouched defaults and hidden conditional
 * arguments, folds changed `toggleString` formats into `{ value, format }`, and
 * clears any sensitive string arguments listed in `remove`.
 */
export function toSdkSteps(
  steps: readonly RecipeStep[],
  operations: readonly OperationDef[],
  remove?: ReadonlyMap<string, ReadonlySet<string>>,
): Step[] {
  const byId = new Map(operations.map((op) => [op.id, op]));

  return steps.map((step) => {
    const definition = byId.get(step.opId);
    const removedArgs = remove?.get(step.uid);
    const entry: Step = { opId: step.opId };
    let args: Arguments | undefined;

    if (definition) {
      for (const original of definition.args) {
        if (!isArgVisible(original, step.args, definition.args)) continue;
        const current = step.args.find((arg) => arg.name === original.name);
        if (!current) continue;

        const removed = removedArgs?.has(original.name) === true;
        const effectiveValue =
          removed && typeof original.value === 'string' && original.type !== 'option'
            ? ''
            : current.value;
        const valueChanged = effectiveValue !== original.value;
        const hasValidToggle =
          original.type === 'toggleString' &&
          current.toggleValue !== undefined &&
          (original.toggleValues?.includes(current.toggleValue) ?? false);
        const formatChanged = hasValidToggle && current.toggleValue !== original.toggleValue;

        if (!valueChanged && !formatChanged) continue;

        args ??= {};
        args[original.name] = formatChanged
          ? { value: String(effectiveValue), format: current.toggleValue! }
          : effectiveValue;
      }
    } else {
      for (const current of step.args) {
        const removed = removedArgs?.has(current.name) === true;
        const effectiveValue =
          removed && typeof current.value === 'string' && current.type !== 'option'
            ? ''
            : current.value;
        args ??= {};
        args[current.name] =
          current.type === 'toggleString' && current.toggleValue !== undefined
            ? { value: String(effectiveValue), format: current.toggleValue }
            : effectiveValue;
      }
    }

    if (args) entry.args = args;
    if (step.disabled) entry.disabled = true;
    return entry;
  });
}

/**
 * Generate a runnable JavaScript (ESM) DecodeBox SDK snippet for a workbench recipe.
 *
 * Always uses `DecodeBox.bake(input, steps)` and a placeholder input with guidance
 * for supplying a `Uint8Array` when exact bytes are needed.
 */
export function toSdkSnippet(
  steps: readonly RecipeStep[],
  operations: readonly OperationDef[],
  options: SdkSnippetOptions = {},
): string {
  const importPath = options.importPath ?? DEFAULT_IMPORT_PATH;
  const sdkSteps = toSdkSteps(steps, operations, options.remove);
  const stepsLiteral = sdkSteps.length === 0 ? '[]' : serializeJsValue(sdkSteps, 2);

  const encoding = options.inputEncoding ? sanitizeComment(options.inputEncoding) : '';
  const encodingNote =
    encoding && encoding !== 'UTF-8'
      ? `// Workbench input encoding: ${encoding} — pass a Uint8Array for exact bytes.\n`
      : '';

  return [
    `import DecodeBox from ${serializeJsValue(importPath)};`,
    '',
    `const steps = ${stepsLiteral};`,
    '',
    `${encodingNote}// Replace with your text input, or pass a Uint8Array for exact bytes:`,
    '// const input = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]);',
    'const input = "";',
    '',
    'const result = await DecodeBox.bake(input, steps);',
    'if (result.error) throw new Error(result.error.message);',
    'console.log(result.output);',
    '',
  ].join('\n');
}

