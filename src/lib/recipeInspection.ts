import type { OperationArg, OperationDef, RecipeStep } from '../engine/types';
import { t } from '../i18n/en';
import { isArgVisible } from './recipeCode';
import { normalizeArgValue } from './recipes';

const copy = t.library;
const state = (step: RecipeStep) => step.disabled ? copy.disabled : copy.enabled;

function display(def: OperationArg, value: OperationArg['value']) {
  if (def.sensitive || normalizeArgValue(def, value) !== value) return;
  if (def.type === 'boolean') return value ? copy.on : copy.off;
  if (def.type === 'number') return String(value);
  if (def.type === 'option' && typeof value === 'string' && def.options?.includes(value)) {
    return def.optionLabels?.[value] ?? value;
  }
}

export function inspectRecipe(
  applied: readonly RecipeStep[],
  saved: readonly RecipeStep[],
  catalogue: ReadonlyMap<string, OperationDef>,
) {
  const name = (step?: RecipeStep) => step ? catalogue.get(step.opId)?.name ?? copy.unavailable : copy.end;
  if (!applied.length) {
    return saved.length
      ? saved.map((step, i) => copy.step(i + 1, name(step), state(step)))
      : [copy.noSteps];
  }

  const mismatch = saved.findIndex((step, i) => step.opId !== applied[i]?.opId);
  if (mismatch !== -1 || applied.length !== saved.length) {
    const i = mismatch === -1 ? saved.length : mismatch;
    return [
      copy.counts(applied.length, saved.length),
      copy.mismatch(i + 1, name(applied[i]), name(saved[i])),
    ];
  }

  const changes: string[] = [];
  for (const [i, right] of saved.entries()) {
    const left = applied[i]!;
    const op = catalogue.get(right.opId);
    if (!op) return [copy.unavailable];
    const add = (detail: string) => changes.push(copy.step(i + 1, op.name, detail));
    if (!!left.disabled !== !!right.disabled) add(copy.pair(state(left), state(right)));

    for (const def of op.args) {
      if (!isArgVisible(def, left.args, op.args) || !isArgVisible(def, right.args, op.args)) continue;
      const a = left.args.find((arg) => arg.name === def.name) ?? def;
      const b = right.args.find((arg) => arg.name === def.name) ?? def;
      if (a.value !== b.value) {
        add(copy.change(def.name, display(def, a.value), display(def, b.value)));
      }
      if (def.type !== 'toggleString') continue;
      const from = a.toggleValue ?? def.toggleValue;
      const to = b.toggleValue ?? def.toggleValue;
      if (from !== to) {
        const safe = (format?: string) =>
          !def.sensitive && format && def.toggleValues?.includes(format) ? format : undefined;
        add(copy.change(copy.format(def.name), safe(from), safe(to)));
      }
    }
  }
  return changes.length ? [copy.summary(changes.length, saved.length), ...changes] : [copy.equal];
}
