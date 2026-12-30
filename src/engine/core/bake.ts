import { checkSize } from '../runtime/limits';
import { runtime } from '../runtime';
import type { BakeResult, OperationArg, OutputType, Recipe, RecipeStep } from '../types';
import { OperationError } from '../types';
import { getOperation, TEXT_EDIT_IDS, TEXT_INPUT_OPERATION_IDS } from '../operations';
import { JSON_FORMATTERS } from './json';
import { asBytes, byteLength, bytesToLatin1, printableRatio, renderText, toBytes } from './bytes';
import { imageMime } from './image';


class ReturnSignal {
  constructor(readonly value: string, readonly formattedJson: boolean) {}
}

/*
 * Going past MAX_BRANCHES means the step cannot produce its whole result.
 * "Ignore errors" must not swallow this, or an outer Fork or Subsection would
 * pass the piece through and the lost data would look like a success again.
 */
class BranchLimitError extends OperationError {}

const STEP_TIMEOUT_MS = 5000;
const RECIPE_TIMEOUT_MS = 15000;
const MAX_BRANCHES = 2000;

// Operations whose final output is exposed as text for SDK string input.
const TEXT_OUTPUT_OPS: ReadonlySet<string> = new Set([
  ...JSON_FORMATTERS,
  'php-serialize',
  'php-deserialize',
]);

function classify(output: string): OutputType {
  const trimmed = output.trim();
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) return 'image';
  if (output.length > 0 && imageMime(asBytes(output)) !== null) return 'image';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
    }
  }
  if (output.length > 0 && printableRatio(asBytes(output)) < 0.85) return 'bytes';
  return 'text';
}

const FORK_ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', '\\': '\\' };

function unescape(text: string): string {
  return text.replace(/\\([nrt0\\])/g, (_, escape: string) => FORK_ESCAPES[escape]!);
}

function argValue(step: RecipeStep, name: string, fallback: string | number | boolean) {
  return step.args.find((a) => a.name === name)?.value ?? fallback;
}

function buildRegex(pattern: string, flags: string): RegExp {
  try {
    return new RegExp(pattern, flags);
  } catch (error) {
    throw new OperationError(
      `Not a valid regular expression: ${error instanceof Error ? error.message : 'parse failed'}`,
    );
  }
}

function applyRegisters(step: RecipeStep, registers: string[]): RecipeStep {
  if (registers.length === 0) return step;

  const substitute = (value: OperationArg['value']): OperationArg['value'] => {
    if (typeof value !== 'string' || !value.includes('$R')) return value;
    return value.replace(/\$R(\d+)/g, (whole, index: string) => registers[Number(index)] ?? whole);
  };

  return { ...step, args: step.args.map((a) => ({ ...a, value: substitute(a.value) })) };
}

function findMerge(steps: RecipeStep[], from: number): number {
  let depth = 0;
  for (let i = from + 1; i < steps.length; i++) {
    const step = steps[i];
    if (!step || step.disabled) continue;
    if (step.opId === 'fork' || step.opId === 'subsection') depth++;
    else if (step.opId === 'merge') {
      if (depth === 0) return i;
      depth--;
    }
  }
  return steps.length;
}

function findLabel(steps: RecipeStep[], name: string): number {
  let depth = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (!step || step.disabled) continue;
    if (step.opId === 'fork' || step.opId === 'subsection') {
      depth++;
    } else if (step.opId === 'merge') {
      if (depth > 0) depth--;
    } else if (depth === 0 && step.opId === 'label' && String(argValue(step, 'Name', '')) === name) {
      return i;
    }
  }
  return -1;
}

interface Machine {
  completed: Set<string>;
  deadline: number;
  encodesText: boolean;
  failedAt: number | null;
  failure: string | null;
}

interface Scope {
  registers: string[];
  jumps: Map<string, number>;
}

async function runStep(
  step: RecipeStep,
  inputIsText: boolean,
  value: string,
  machine: Machine,
  registers: string[],
): Promise<string> {
  const operation = getOperation(step.opId);
  if (!operation) throw new OperationError(`Unknown operation '${step.opId}'.`);

  const prepared = applyRegisters(step, registers);

  const budget = operation.budgetMs ?? STEP_TIMEOUT_MS;
  if (budget > STEP_TIMEOUT_MS) {
    machine.deadline = Math.max(machine.deadline, runtime.now() + budget + 1000);
  }

  return runtime.timed(() => operation.run(value, prepared.args, inputIsText), budget,
    () => new OperationError(operation.name + ' took longer than ' + budget + 'ms.'));
}

// These edits operate on the original string, without crossing a byte boundary.
const STRING_EDITS = new Set([
  ...TEXT_EDIT_IDS, 'remove-null-bytes', 'head', 'tail',
  'split', 'sort', 'unique', 'pad-lines',
]);

const NON_ASCII = /[\u0080-\uffff]/;

function utf8ByteString(text: string): string {
  return NON_ASCII.test(text) ? bytesToLatin1(toBytes(text)) : text;
}

// A merged value must have one representation. Keep text as text until a
// branch produces non-ASCII bytes, then encode only the still-literal pieces as UTF-8.
function collectParts(isText: boolean, encodesText: boolean) {
  let value = '';
  return {
    append(part: string, partIsText: boolean) {
      if (isText && !partIsText && NON_ASCII.test(part)) {
        if (encodesText) value = utf8ByteString(value);
        isText = false;
      }
      value += encodesText && !isText && partIsText ? utf8ByteString(part) : part;
      checkSize(value.length);
    },
    result: () => ({ value, isText }),
  };
}

interface Piece {
  value: string;
  formattedJson?: boolean;
  isText: boolean;
}

async function runBranch(
  body: RecipeStep[],
  piece: Piece,
  machine: Machine,
  scope: Scope,
  offset: number,
  forgiving: boolean,
): Promise<Piece> {
  const branchScope: Scope = {
    registers: [...scope.registers],
    jumps: new Map(),
  };
  try {
    return await execute(body, piece.value, machine, branchScope, offset, piece.isText);
  } catch (error) {
    if (error instanceof ReturnSignal || error instanceof BranchLimitError || !forgiving) {
      throw error;
    }
    machine.failedAt = null;
    machine.failure = null;
    return piece;
  }
}

async function execute(
  steps: RecipeStep[],
  input: string,
  machine: Machine,
  scope: Scope,
  offset: number,
  inputIsText: boolean,
): Promise<Piece> {
  let value = input;
  let pc = 0;
  let formattedJson = false;

  while (pc < steps.length) {
    if (runtime.now() > machine.deadline) {
      throw new OperationError(`The recipe ran for longer than ${RECIPE_TIMEOUT_MS}ms.`);
    }

    const step = steps[pc];
    if (!step || step.disabled) {
      pc++;
      continue;
    }

    const absolute = offset + pc;
    let completed = true;

    try {
      switch (step.opId) {
        case 'comment':
        case 'label':
        case 'merge': {
          pc++;
          continue;
        }

        case 'return':
          throw new ReturnSignal(value, formattedJson);

        case 'register': {
          const pattern = String(argValue(step, 'Pattern', ''));
          if (pattern.length === 0) {
            throw new OperationError('Register needs a pattern with capture groups.');
          }
          const found = buildRegex(pattern, argValue(step, 'Case insensitive', false) ? 'i' : '').exec(
            value,
          );
          if (found) scope.registers = found.slice(1).map((group) => group ?? '');
          pc++;
          continue;
        }

        case 'jump':
        case 'conditional-jump': {
          const name = String(argValue(step, 'Label', ''));
          const limit = Number(argValue(step, 'Maximum jumps', 10));

          if (step.opId === 'conditional-jump') {
            const pattern = String(argValue(step, 'Pattern', ''));
            const matched =
              pattern.length > 0 && buildRegex(pattern, '').test(value);
            if (matched === Boolean(argValue(step, 'Invert', false))) {
              pc++;
              continue;
            }
          }

          const key = `${absolute}:${name}`;
          const taken = scope.jumps.get(key) ?? 0;
          if (taken >= limit) {
            pc++;
            continue;
          }
          scope.jumps.set(key, taken + 1);

          const target = findLabel(steps, name);
          if (target === -1) throw new OperationError(`No label called '${name}' in this recipe.`);
          pc = target + 1;
          continue;
        }

        case 'fork': {
          const end = findMerge(steps, pc);
          const body = steps.slice(pc + 1, end);
          const splitOn = unescape(String(argValue(step, 'Split on', '\\n')));
          const joinWith = unescape(String(argValue(step, 'Join with', '\\n')));
          const forgiving = Boolean(argValue(step, 'Ignore errors', true));

          const branches = splitOn.length === 0 ? [value] : value.split(splitOn);
          if (branches.length > MAX_BRANCHES) {
            throw new BranchLimitError(
              `Fork split the input into ${branches.length} pieces, more than the limit of ${MAX_BRANCHES}.`,
            );
          }

          const parts = collectParts(inputIsText, machine.encodesText);
          for (const [i, branch] of branches.entries()) {
            if (i > 0) parts.append(joinWith, inputIsText);
            const result = await runBranch(
              body, { value: branch, isText: inputIsText }, machine, scope, offset + pc + 1, forgiving,
            );
            parts.append(result.value, result.isText);
          }

          ({ value, isText: inputIsText } = parts.result());
          formattedJson = false;
          pc = end + 1;
          continue;
        }

        case 'subsection': {
          const end = findMerge(steps, pc);
          const body = steps.slice(pc + 1, end);
          const pattern = String(argValue(step, 'Pattern', ''));
          if (pattern.length === 0) throw new OperationError('Subsection needs a pattern.');

          const regex = buildRegex(
            pattern,
            argValue(step, 'Case insensitive', false) ? 'gi' : 'g',
          );
          const forgiving = Boolean(argValue(step, 'Ignore errors', true));

          const sections: RegExpExecArray[] = [];
          for (const found of value.matchAll(regex)) {
            if (found[0].length === 0) continue;
            if (sections.length === MAX_BRANCHES) {
              throw new BranchLimitError(
                `Subsection matched more than the limit of ${MAX_BRANCHES} sections.`,
              );
            }
            sections.push(found);
          }

          const parts = collectParts(inputIsText, machine.encodesText);
          let cursor = 0;
          for (const found of sections) {
            const at = found.index ?? 0;

            parts.append(value.slice(cursor, at), inputIsText);
            const result = await runBranch(
              body, { value: found[0], isText: inputIsText }, machine, scope, offset + pc + 1, forgiving,
            );
            parts.append(result.value, result.isText);
            cursor = at + found[0].length;
          }

          parts.append(value.slice(cursor), inputIsText);
          ({ value, isText: inputIsText } = parts.result());
          formattedJson = false;
          pc = end + 1;
          continue;
        }

        default: {
          // Text adapters that read text expect UTF-8 bytes. Write-only text
          // operations must receive their raw input unchanged.
          if (inputIsText && machine.encodesText && TEXT_INPUT_OPERATION_IDS.has(step.opId)) {
            value = utf8ByteString(value);
          }
          value = await runStep(step, inputIsText, value, machine, scope.registers);
          formattedJson = TEXT_OUTPUT_OPS.has(step.opId);
          inputIsText &&= STRING_EDITS.has(step.opId);
          pc++;
        }
      }
      checkSize(value.length);
    } catch (error) {
      completed = error instanceof ReturnSignal && step.opId === 'return';
      if (error instanceof ReturnSignal) throw error;
      machine.failedAt ??= absolute;
      machine.failure ??= error instanceof Error ? error.message : 'Operation failed.';
      throw error;
    } finally {
      if (completed) {
        machine.completed.delete(step.opId);
        machine.completed.add(step.opId);
      }
    }
  }

  return { value, isText: inputIsText, formattedJson };
}

// Operations whose SDK string calls need UTF-8 tracking so literal
// strings (e.g. "\u00C3\u00A9") are not mistaken for pre-encoded UTF-8 bytes.
const TRACKED_TEXT_OPERATIONS: ReadonlySet<string> = new Set([
  'from-data-uri',
  ...TEXT_OUTPUT_OPS,
  'to-html-entity',
  'to-charcode',
  'unicode-text-format',
]);

export async function bake(input: string, recipe: Recipe, inputIsText = false): Promise<BakeResult> {
  const started = runtime.now();
  const machine: Machine = {
    completed: new Set(),
    deadline: started + RECIPE_TIMEOUT_MS,
    // These steps need the text before them as UTF-8. Other recipes keep SDK text as it is.
    encodesText: recipe.steps.some((step) =>
      !step.disabled && TRACKED_TEXT_OPERATIONS.has(step.opId),
    ),
    failedAt: null,
    failure: null,
  };
  const scope: Scope = {
    registers: [],
    jumps: new Map(),
  };

  // Keep the byte string for downstream operations and byte counts. Only the
  // final JSON result of a text SDK call is exposed as a JavaScript string.
  function finish(value: string, formattedJson = false): BakeResult {
    const output = inputIsText && formattedJson ? renderText(value) : value;
    return {
      completedOperations: [...machine.completed],
      output,
      outputType: classify(output),
      byteLength: byteLength(value),
      durationMs: runtime.now() - started,
    };
  }

  try {
    const result = await execute(recipe.steps, input, machine, scope, 0, inputIsText);
    return finish(result.value, result.formattedJson);
  } catch (error) {
    if (error instanceof ReturnSignal) return finish(error.value, error.formattedJson);

    return {
      completedOperations: [...machine.completed],
      output: '',
      outputType: 'text',
      byteLength: 0,
      durationMs: runtime.now() - started,
      error: {
        stepIndex: machine.failedAt ?? 0,
        message:
          machine.failure ?? (error instanceof Error ? error.message : 'The recipe failed.'),
      },
    };
  }
}
