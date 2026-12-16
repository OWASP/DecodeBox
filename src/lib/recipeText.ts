import type { OperationDef, RecipeStep } from '../engine';
import { randomId } from '../engine';
import { normalizeArgValue } from './recipes';


interface TextStep {
  op: string;
  args?: Record<string, string | number | boolean>;
  /** The format chosen for arguments that have a format switch, by argument name. */
  toggles?: Record<string, string>;
  disabled?: boolean;
}

export function toText(steps: RecipeStep[], operations: OperationDef[]): string {
  const plain: TextStep[] = steps.map((step) => {
    const definition = operations.find((op) => op.id === step.opId);
    const entry: TextStep = { op: step.opId };

    for (const arg of step.args) {
      const original = definition?.args.find((a) => a.name === arg.name);
      if (original && original.value !== arg.value) {
        entry.args ??= {};
        entry.args[arg.name] = arg.value;
      }
    }

    for (const arg of step.args) {
      const original = definition?.args.find((a) => a.name === arg.name);
      if (original && arg.toggleValue !== undefined && arg.toggleValue !== original.toggleValue) {
        entry.toggles ??= {};
        entry.toggles[arg.name] = arg.toggleValue;
      }
    }

    if (step.disabled) entry.disabled = true;
    return entry;
  });

  return JSON.stringify(plain, null, 2);
}

export interface ParseResult {
  steps?: RecipeStep[];
  error?: string;
}

/**
 * `previous` is the recipe the text was made from. A step keeps its `uid` when the step at the
 * same position has the same operation, so breakpoints and the selected step survive an edit.
 */
export function fromText(
  text: string,
  operations: OperationDef[],
  previous: RecipeStep[] = [],
): ParseResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { steps: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Not valid JSON' };
  }

  if (!Array.isArray(parsed)) return { error: 'The recipe must be an array of steps.' };

  const steps: RecipeStep[] = [];

  for (const [index, raw] of parsed.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      return { error: `Step ${index + 1} is not an object.` };
    }

    const entry = raw as TextStep;
    if (typeof entry.op !== 'string') {
      return { error: `Step ${index + 1} has no "op" name.` };
    }

    const definition = operations.find((op) => op.id === entry.op);
    if (!definition) {
      return { error: `Step ${index + 1}: no operation called "${entry.op}".` };
    }

    if (entry.args !== undefined) {
      if (typeof entry.args !== 'object' || entry.args === null) {
        return { error: `Step ${index + 1}: "args" must be an object.` };
      }
      for (const name of Object.keys(entry.args)) {
        if (!definition.args.some((a) => a.name === name)) {
          return { error: `Step ${index + 1}: "${definition.name}" has no argument "${name}".` };
        }
      }
    }

    if (entry.toggles !== undefined) {
      if (typeof entry.toggles !== 'object' || entry.toggles === null) {
        return { error: `Step ${index + 1}: "toggles" must be an object.` };
      }
      for (const name of Object.keys(entry.toggles)) {
        const match = definition.args.find((a) => a.name === name);
        if (!match) {
          return { error: `Step ${index + 1}: "${definition.name}" has no argument "${name}".` };
        }
        if (!match.toggleValues) {
          return { error: `Step ${index + 1}: "${name}" has no format to switch.` };
        }
      }
    }

    const before = previous[index];
    steps.push({
      uid: before?.opId === entry.op ? before.uid : randomId(entry.op),
      opId: entry.op,
      args: definition.args.map((arg) => {
        const chosen = entry.toggles?.[arg.name];
        const listed = typeof chosen === 'string' && arg.toggleValues?.includes(chosen);
        return {
          ...arg,
          value: normalizeArgValue(arg, entry.args?.[arg.name]),
          ...(listed ? { toggleValue: chosen } : {}),
        };
      }),
      disabled: entry.disabled === true,
    });
  }

  return { steps };
}
