import type { OperationDef, RecipeStep } from '../engine';
import { randomId } from '../engine';
import { normalizeArgValue } from './recipes';
import { t } from '../i18n/en';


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
  warning?: string;
}

const STEP_KEYS = new Set(['op', 'args', 'toggles', 'disabled']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface ParseOptions {
  strict?: boolean;
  makeUid?: (opId: string) => string;
}

/**
 * `previous` is the recipe the text was made from. A step keeps its `uid` when the step at the
 * same position has the same operation, so breakpoints and the selected step survive an edit.
 *
 * The shape of the text is always checked. A bad value or format falls back to the default, as
 * it does for imports and share links, unless `strict` is set: the editor sets it, because there
 * the person can still fix the text. On a matching step, warn about the first unsupported
 * setting kept unchanged without exposing its value or blocking unrelated edits.
 */
export function fromText(
  text: string,
  operations: OperationDef[],
  previous: RecipeStep[] = [],
  { strict = false, makeUid = randomId }: ParseOptions = {},
): ParseResult {
  const trimmed = text.trim();
  const errors = t.recipe.textError;
  if (!trimmed) return strict ? { error: errors.empty } : { steps: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    return { error: errors.notJson(error instanceof Error ? error.message : '') };
  }

  if (!Array.isArray(parsed)) return { error: errors.notArray };

  const steps: RecipeStep[] = [];
  let warning: string | undefined;

  for (const [index, entry] of parsed.entries()) {
    const at = index + 1;
    if (!isObject(entry)) return { error: errors.notObject(at) };

    const { op, args = {}, toggles = {}, disabled = false } = entry;
    if (typeof op !== 'string') return { error: errors.noOp(at) };

    const unknown = Object.keys(entry).find((key) => !STEP_KEYS.has(key));
    if (unknown !== undefined) return { error: errors.unknownKey(at, unknown) };

    const definition = operations.find((o) => o.id === op);
    if (!definition) return { error: errors.unknownOp(at, op) };
    if (!isObject(args)) return { error: errors.mustBeObject(at, 'args') };
    if (!isObject(toggles)) return { error: errors.mustBeObject(at, 'toggles') };
    if (typeof disabled !== 'boolean') return { error: errors.disabledType(at) };

    const unlisted = [...Object.keys(args), ...Object.keys(toggles)].find(
      (name) => !definition.args.some((a) => a.name === name),
    );
    if (unlisted !== undefined) return { error: errors.unknownArg(at, definition.name, unlisted) };

    const before = previous[index]?.opId === op ? previous[index] : undefined;
    const resolved: RecipeStep['args'] = [];

    for (const arg of definition.args) {
      const held = before?.args.find((a) => a.name === arg.name);
      let { value, toggleValue } = arg;

      if (Object.hasOwn(args, arg.name)) {
        const given = args[arg.name];
        const normalized = normalizeArgValue(arg, given);
        if (normalized === given) value = normalized;
        else if (held && given === held.value) {
          value = held.value;
          if (strict) warning ??= t.recipe.textWarning(at, arg.name);
        } else if (strict) {
          return {
            error: arg.options
              ? errors.badOption(at, arg.name, arg.options.join(', '))
              : errors.badValue(at, arg.name),
          };
        }
      }

      if (Object.hasOwn(toggles, arg.name)) {
        const given = toggles[arg.name];
        if (typeof given === 'string' && arg.toggleValues?.includes(given)) {
          toggleValue = given;
        } else if (held && given === held.toggleValue) {
          // Older shares can carry format metadata even on arguments without a selector.
          toggleValue = held.toggleValue;
          if (strict) warning ??= t.recipe.textWarning(at, arg.name);
        } else if (!arg.toggleValues) {
          return { error: errors.noFormat(at, arg.name) };
        } else if (strict) {
          return { error: errors.badFormat(at, arg.name, arg.toggleValues.join(', ')) };
        }
      }

      resolved.push({ ...arg, value, ...(toggleValue === undefined ? {} : { toggleValue }) });
    }

    steps.push({ uid: before?.uid ?? makeUid(op), opId: op, args: resolved, disabled });
  }

  return warning ? { steps, warning } : { steps };
}

/** The same checks without creating step ids, for feedback while the person types. */
export function checkText(
  text: string,
  operations: OperationDef[],
  previous: RecipeStep[],
): Pick<ParseResult, 'error' | 'warning'> {
  const { error, warning } = fromText(text, operations, previous, { strict: true, makeUid: () => '' });
  return { error, warning };
}
