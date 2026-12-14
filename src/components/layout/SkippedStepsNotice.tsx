import { TriangleAlert, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';

// Ids come from the link, so bound how much of them reaches the screen.
const MAX_NAMES = 5;
const MAX_NAME_LENGTH = 64;

/** Sits above the workspace so it shows in every view and on every mobile tab. */
export function SkippedStepsNotice() {
  const skipped = useStore((s) => s.skippedShareSteps);
  const dismiss = useStore((s) => s.dismissSkippedShareSteps);
  if (skipped.length === 0) return null;

  const names = [...new Set(skipped)];
  const shown = names
    .slice(0, MAX_NAMES)
    .map((name) => (name.length > MAX_NAME_LENGTH ? `${name.slice(0, MAX_NAME_LENGTH)}…` : name))
    .join(', ');

  return (
    <div
      role="alert"
      className="flex shrink-0 items-start gap-1.5 border-b border-line px-2 py-1.5"
      style={{ backgroundColor: 'var(--amber-wash)' }}
    >
      <TriangleAlert size={12} aria-hidden="true" className="mt-[2px] shrink-0" style={{ color: 'var(--amber)' }} />
      <p className="min-w-0 flex-1 text-micro break-words text-text">
        {t.share.skipped(skipped.length, shown, names.length - MAX_NAMES)}
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t.recipe.dismiss}
        title={t.recipe.dismiss}
        className="grid h-5 w-5 shrink-0 place-items-center rounded-xs text-faint hover:bg-surface-3 hover:text-text"
      >
        <X size={11} aria-hidden="true" />
      </button>
    </div>
  );
}
