import { useDeferredValue, useMemo } from 'react';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';
import { checkText, fromText, toText } from '../../lib/recipeText';
import { cx } from '../ui/helpers';

const quiet =
  'rounded-control border border-line px-3 py-1.5 text-xs2 text-muted hover:text-text disabled:opacity-40';
const primary =
  'rounded-control bg-accent px-3 py-1.5 text-xs2 font-semibold text-white hover:brightness-110 disabled:opacity-40';

/**
 * Edits the recipe as JSON. The step list stays the source of truth: the draft lives in the store,
 * so it outlasts this component, and replaces the recipe only when the person applies it.
 */
export function RecipeTextEditor({ onDone }: { onDone: () => void }) {
  const steps = useStore((s) => s.steps);
  const operations = useStore((s) => s.operations);
  const draft = useStore((s) => s.recipeDraft);
  const setDraft = useStore((s) => s.setRecipeDraft);
  const setSteps = useStore((s) => s.setSteps);

  const current = useMemo(() => toText(steps, operations), [steps, operations]);
  const text = draft?.text ?? current;
  const dirty = text !== current;
  const conflict = draft !== null && dirty && draft.base !== current;

  // Deferred so that checking a large recipe does not hold up typing.
  const deferred = useDeferredValue(text);
  const { error, warning } = useMemo(
    () => checkText(deferred, operations, steps),
    [deferred, operations, steps],
  );

  const edit = (next: string) => {
    // During a conflict the original base and the current recipe differ.
    setDraft(next === current ? null : { text: next, base: draft?.base ?? current });
  };

  const apply = () => {
    const parsed = fromText(text, operations, steps, { strict: true });
    if (!parsed.steps || !dirty) return;
    setDraft(null);
    setSteps(parsed.steps);
    onDone();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2 py-1.5">
      <label htmlFor="recipe-text" className="text-micro text-faint">
        {t.recipe.textLabel}
      </label>
      <textarea
        id="recipe-text"
        value={text}
        onChange={(e) => edit(e.target.value)}
        spellCheck={false}
        dir="ltr"
        aria-invalid={error ? true : undefined}
        aria-describedby="recipe-text-status"
        className={cx(
          'min-h-24 w-full flex-1 resize-none rounded-control border bg-surface-2 p-2.5',
          'font-mono text-micro leading-relaxed outline-hidden focus:border-accent-line',
          error ? 'border-danger' : 'border-line',
        )}
      />
      <div
        id="recipe-text-status"
        role={error || conflict ? 'alert' : 'status'}
        className="text-micro break-words text-faint"
      >
        {conflict && <p style={{ color: 'var(--amber)' }}>{t.recipe.textConflict}</p>}
        {warning && <p style={{ color: 'var(--amber)' }}>{warning}</p>}
        {error ? (
          <p style={{ color: 'var(--red)' }}>{error}</p>
        ) : conflict ? null : (
          <p>{dirty ? t.recipe.textReady : t.recipe.textHint}</p>
        )}
        {dirty && <p>{t.recipe.textRunNote}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => setDraft(null)} disabled={!dirty} className={quiet}>
          {conflict ? t.recipe.textReload : t.recipe.discardText}
        </button>
        <button
          type="button"
          onClick={apply}
          disabled={!dirty || error !== undefined}
          className={primary}
        >
          {conflict ? t.recipe.textOverwrite : t.recipe.applyText}
        </button>
      </div>
    </div>
  );
}
