import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';
import { fromText, toText } from '../../lib/recipeText';
import { cx } from '../ui/helpers';

/**
 * Edits the recipe as JSON. The step list stays the source of truth: this only holds a draft,
 * and the draft replaces the recipe only when it parses and the person applies it.
 */
export function RecipeTextEditor({ onDone, hidden = false }: { onDone: () => void; hidden?: boolean }) {
  const steps = useStore((s) => s.steps);
  const operations = useStore((s) => s.operations);
  const setSteps = useStore((s) => s.setSteps);

  const current = useMemo(() => toText(steps, operations), [steps, operations]);
  const [draft, setDraft] = useState(current);

  // A change made elsewhere (dropping in an operation, applying a hint) refreshes the draft,
  // unless the person has already started typing.
  const base = useRef(current);
  useEffect(() => {
    const previous = base.current;
    base.current = current;
    setDraft((now) => (now === previous ? current : now));
  }, [current]);

  const parsed = useMemo(() => fromText(draft, operations, steps), [draft, operations, steps]);
  const dirty = draft !== current;
  const error = parsed.error;

  const apply = () => {
    if (!parsed.steps || !dirty) return;
    // Show the recipe as the app writes it, so the applied draft no longer counts as a change.
    setDraft(toText(parsed.steps, operations));
    setSteps(parsed.steps);
    onDone();
  };

  return (
    <div
      hidden={hidden}
      className={cx('min-h-0 flex-1 flex-col gap-1.5 px-2 py-1.5', hidden ? 'hidden' : 'flex')}
    >
      <label htmlFor="recipe-text" className="text-micro text-faint">
        {t.recipe.textLabel}
      </label>
      <textarea
        id="recipe-text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        spellCheck={false}
        dir="ltr"
        aria-invalid={error ? true : undefined}
        aria-describedby="recipe-text-status"
        className={cx(
          'min-h-0 w-full flex-1 resize-none rounded-control border bg-surface-2 p-2.5',
          'font-mono text-micro leading-relaxed outline-hidden focus:border-accent-line',
          error ? 'border-danger' : 'border-line',
        )}
      />
      <p id="recipe-text-status" role={error ? 'alert' : 'status'} className="text-micro break-words text-faint">
        {error ? (
          <span style={{ color: 'var(--red)' }}>{error}</span>
        ) : dirty ? (
          t.recipe.textReady
        ) : (
          t.recipe.textHint
        )}
      </p>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setDraft(current)}
          disabled={!dirty}
          className="rounded-control border border-line px-3 py-1.5 text-xs2 text-muted hover:text-text disabled:opacity-40"
        >
          {t.recipe.discardText}
        </button>
        <button
          type="button"
          onClick={apply}
          disabled={!dirty || error !== undefined}
          className="rounded-control bg-accent px-3 py-1.5 text-xs2 font-semibold text-white hover:brightness-110 disabled:opacity-40"
        >
          {t.recipe.applyText}
        </button>
      </div>
    </div>
  );
}
