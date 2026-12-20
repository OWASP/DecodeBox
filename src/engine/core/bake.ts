import { checkSize } from '../runtime/limits';
import { runtime } from '../runtime';
import type { BakeResult, OperationArg, OutputType, Recipe, RecipeStep } from '../types';
import { OperationError } from '../types';
import { getOperation } from '../operations';
import { asBytes, byteLength, printableRatio } from './bytes';
import { imageMime } from './image';


class ReturnSignal {
  constructor(readonly value: string) {}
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

interface Machine {
  completed: Set<string>;
  registers: string[];
  jumps: Map<string, number>;
  deadline: number;
  failedAt: number | null;
  failure: string | null;
}

async function runStep(
  step: RecipeStep,
  inputIsText: boolean,
  value: string,
  machine: Machine,
): Promise<string> {
  const operation = getOperation(step.opId);
  if (!operation) throw new OperationError(`Unknown operation '${step.opId}'.`);

  const prepared = applyRegisters(step, machine.registers);

  const budget = operation.budgetMs ?? STEP_TIMEOUT_MS;
  if (budget > STEP_TIMEOUT_MS) {
    machine.deadline = Math.max(machine.deadline, runtime.now() + budget + 1000);
  }

  return runtime.timed(() => operation.run(value, prepared.args, inputIsText), budget,
    () => new OperationError(operation.name + ' took longer than ' + budget + 'ms.'));
}

async function execute(
  steps: RecipeStep[],
  input: string,
  machine: Machine,
  offset: number,
  inputIsText: boolean,
): Promise<{ value: string; isText: boolean }> {
  let value = input;
  let pc = 0;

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
          throw new ReturnSignal(value);

        case 'register': {
          const pattern = String(argValue(step, 'Pattern', ''));
          if (pattern.length === 0) {
            throw new OperationError('Register needs a pattern with capture groups.');
          }
          const found = buildRegex(pattern, argValue(step, 'Case insensitive', false) ? 'i' : '').exec(
            value,
          );
          if (found) machine.registers = found.slice(1).map((group) => group ?? '');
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
          const taken = machine.jumps.get(key) ?? 0;
          if (taken >= limit) {
            pc++;
            continue;
          }
          machine.jumps.set(key, taken + 1);

          const target = steps.findIndex(
            (s) => !s.disabled && s.opId === 'label' && String(argValue(s, 'Name', '')) === name,
          );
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

          const branchIsText = inputIsText;
          const results: string[] = [];
          let total = 0;
          for (const branch of branches) {
            try {
              const result = await execute(body, branch, machine, offset + pc + 1, branchIsText);
              results.push(result.value);
              inputIsText &&= result.isText;
            } catch (error) {
              if (error instanceof ReturnSignal || error instanceof BranchLimitError || !forgiving) {
                throw error;
              }
              machine.failedAt = null;
              machine.failure = null;
              results.push(branch);
            }
            total += results[results.length - 1]!.length + (results.length > 1 ? joinWith.length : 0);
            checkSize(total);
          }

          value = results.join(joinWith);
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

          let out = '';
          let cursor = 0;

          const sectionIsText = inputIsText;
          for (const found of sections) {
            const at = found.index ?? 0;

            out += value.slice(cursor, at);
            try {
              const result = await execute(body, found[0], machine, offset + pc + 1, sectionIsText);
              out += result.value;
              inputIsText &&= result.isText;
            } catch (error) {
              if (error instanceof ReturnSignal || error instanceof BranchLimitError || !forgiving) {
                throw error;
              }
              machine.failedAt = null;
              machine.failure = null;
              out += found[0];
            }
            checkSize(out.length);
            cursor = at + found[0].length;
          }

          value = out + value.slice(cursor);
          pc = end + 1;
          continue;
        }

        default: {
          value = await runStep(step, inputIsText, value, machine);
          inputIsText = false;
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

  return { value, isText: inputIsText };
}

export async function bake(input: string, recipe: Recipe, inputIsText = false): Promise<BakeResult> {
  const started = runtime.now();
  const machine: Machine = {
    completed: new Set(),
    registers: [],
    jumps: new Map(),
    deadline: started + RECIPE_TIMEOUT_MS,
    failedAt: null,
    failure: null,
  };

  try {
    const { value: output } = await execute(recipe.steps, input, machine, 0, inputIsText);
    return {
      completedOperations: [...machine.completed],
      output,
      outputType: classify(output),
      byteLength: byteLength(output),
      durationMs: runtime.now() - started,
    };
  } catch (error) {
    if (error instanceof ReturnSignal) {
      return {
        completedOperations: [...machine.completed],
        output: error.value,
        outputType: classify(error.value),
        byteLength: byteLength(error.value),
        durationMs: runtime.now() - started,
      };
    }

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
