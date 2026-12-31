import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, TriangleAlert } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';
import { toSdkSnippet } from '../../lib/recipeCode';
import { encodeShare, reviewShare, ShareTooLargeError, shareUrl } from '../../lib/share';
import { findUnmarkedSecrets } from '../../lib/shareFindings';
import { cx } from './helpers';
import { Button } from './primitives';
import { Dialog } from './Dialog';

const LONG_URL = 2000;
const TABS = ['link', 'code'] as const;
type ShareTab = (typeof TABS)[number];

export function ShareDialog() {
  const steps = useStore((s) => s.steps);
  const input = useStore((s) => s.input);
  const encoding = useStore((s) => s.inputEncoding);
  const operations = useStore((s) => s.operations);
  const setDialog = useStore((s) => s.setDialog);

  const [tab, setTab] = useState<ShareTab>('link');
  const [includeInput, setIncludeInput] = useState(false);
  const [copiedText, setCopiedText] = useState('');
  const tabRefs = useRef<Record<ShareTab, HTMLButtonElement | null>>({ link: null, code: null });
  const mounted = useRef(true);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyRequestId = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (copyTimer.current !== undefined) {
        clearTimeout(copyTimer.current);
        copyTimer.current = undefined;
      }
    };
  }, []);

  const review = useMemo(
    () => reviewShare(steps, operations, findUnmarkedSecrets(steps)),
    [steps, operations],
  );
  const [approved, setApproved] = useState<typeof review>();
  const needsReview = review.size > 0 && approved !== review;
  const request = useMemo(
    () => ({ steps, operations, input: includeInput ? { value: input, encoding } : undefined }),
    [steps, operations, input, encoding, includeInput],
  );
  const [result, setResult] = useState<{ request: typeof request; url: string; error: string }>();
  // A result for an earlier request is stale: show and copy nothing until the new one arrives.
  const current = result?.request === request ? result : undefined;
  const url = current?.url ?? '';
  const error = current?.error ?? '';
  const snippet = useMemo(
    () => (needsReview ? '' : toSdkSnippet(steps, operations, { inputEncoding: encoding, remove: review })),
    [needsReview, steps, operations, encoding, review],
  );
  const snippetLines = useMemo(
    () => (snippet ? snippet.trimEnd().split('\n').length : 0),
    [snippet],
  );
  const activeText = tab === 'link' ? url : snippet;
  const copied = activeText !== '' && copiedText === activeText;

  useEffect(() => {
    if (needsReview) return;
    let cancelled = false;
    encodeShare(request.steps, request.operations, request.input, review).then(
      (fragment) => {
        if (!cancelled) setResult({ request, url: shareUrl(fragment), error: '' });
      },
      (reason: unknown) => {
        if (cancelled) return;
        const message = !(reason instanceof ShareTooLargeError)
          ? t.share.failed
          : request.input
            ? t.share.inputTooLarge
            : t.share.recipeTooLarge;
        setResult({ request, url: '', error: message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [request, review, needsReview]);

  const copy = async (target: string) => {
    const requestId = ++copyRequestId.current;
    try {
      await navigator.clipboard.writeText(target);
      if (!mounted.current || copyRequestId.current !== requestId) return;
      setCopiedText(target);
      if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        copyTimer.current = undefined;
        // A pending or failed retry must not extend the last successful copy's feedback.
        if (mounted.current) setCopiedText('');
      }, 1600);
    } catch {
    }
  };

  const onTabKeyDown = (event: React.KeyboardEvent) => {
    let next: ShareTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      next = tab === 'link' ? 'code' : 'link';
    } else if (event.key === 'Home') {
      next = 'link';
    } else if (event.key === 'End') {
      next = 'code';
    }
    if (!next) return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  const dialog = {
    title: t.share.title,
    subtitle: t.share.subtitle,
    closeLabel: t.common.close,
    onClose: () => setDialog(null),
  };

  if (needsReview) {
    return (
      <Dialog key="review" {...dialog}>
        <p
          role="alert"
          className="flex items-center gap-2 text-xs2"
          style={{ color: 'var(--amber)' }}
        >
          <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
          <span dir="auto">{t.share.sensitive}</span>
        </p>
        <p dir="auto" className="mt-2 text-micro text-muted">{t.share.review}</p>
        <ul className="mt-3 space-y-1 text-xs2 wrap-anywhere">
          {steps.map((step, index) => {
            const names = review.get(step.uid);
            if (!names) return null;
            const op = operations.find((o) => o.id === step.opId);
            return (
              <li key={step.uid} dir="auto">
                {index + 1}. {op?.name} — {[...names].join(', ')}
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button onClick={dialog.onClose}>{t.share.cancel}</Button>
          <Button variant="primary" onClick={() => setApproved(review)}>
            {t.share.sanitize}
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog {...dialog}>
      <div
        role="tablist"
        aria-label={t.share.modes}
        onKeyDown={onTabKeyDown}
        className="mb-4 flex items-center gap-1 border-b border-line pb-2"
      >
        {TABS.map((mode) => (
          <button
            key={mode}
            ref={(el) => {
              tabRefs.current[mode] = el;
            }}
            id={`share-tab-${mode}`}
            type="button"
            role="tab"
            aria-selected={tab === mode}
            aria-controls={`share-panel-${mode}`}
            tabIndex={tab === mode ? 0 : -1}
            onClick={() => setTab(mode)}
            className={cx(
              'rounded-control px-2.5 py-1 text-xs2 font-medium transition-colors',
              'focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-(--accent)',
              tab === mode
                ? 'bg-accent-soft text-text'
                : 'text-faint hover:bg-surface-3 hover:text-muted',
            )}
            style={tab === mode ? { color: 'var(--accent-text)' } : undefined}
          >
            {t.share.tabs[mode]}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="share-panel-link"
        aria-labelledby="share-tab-link"
        hidden={tab !== 'link'}
      >
        {tab === 'link' && (
          <>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={includeInput}
                onChange={(e) => setIncludeInput(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-(--accent)"
              />
              <span>
                <span className="text-xs2">{t.share.includeInput}</span>
                <span className="mt-0.5 block text-micro text-faint">{t.share.includeInputHint}</span>
              </span>
            </label>

            {includeInput && (
              <p
                className="mt-3 flex items-start gap-2 rounded-control border px-2.5 py-2 text-micro"
                style={{ borderColor: 'var(--amber)', color: 'var(--amber)' }}
              >
                <TriangleAlert size={13} aria-hidden="true" className="mt-px shrink-0" />
                {t.share.inputWarning}
              </p>
            )}

            {error && (
              <p role="alert" className="mt-3 text-micro" style={{ color: 'var(--amber)' }}>
                {error}
              </p>
            )}

            <div className="mt-4">
              <label htmlFor="share-url" className="mb-1 block text-micro text-faint">
                {t.share.link}
              </label>
              <textarea
                id="share-url"
                readOnly
                value={url}
                rows={3}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full resize-none rounded-control border border-line bg-surface-2 p-2.5 font-mono text-micro leading-relaxed outline-hidden focus:border-accent-line"
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span
                  className="font-mono text-micro"
                  style={{ color: url.length > LONG_URL ? 'var(--amber)' : 'var(--text-faint)' }}
                >
                  {url &&
                    (url.length > LONG_URL ? t.share.tooLong(url.length) : t.share.length(url.length))}
                </span>
                <Button variant="primary" onClick={() => void copy(url)} disabled={url.length === 0}>
                  {copied ? (
                    <>
                      <Check size={13} aria-hidden="true" />
                      {t.share.copied}
                    </>
                  ) : (
                    <>
                      <Copy size={13} aria-hidden="true" />
                      {t.share.copy}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <div
        role="tabpanel"
        id="share-panel-code"
        aria-labelledby="share-tab-code"
        hidden={tab !== 'code'}
      >
        {tab === 'code' && (
          <>
            <p dir="auto" className="text-micro text-muted">
              {t.share.codeHint}
            </p>

            {review.size > 0 && (
              <p
                dir="auto"
                className="mt-3 flex items-start gap-2 rounded-control border px-2.5 py-2 text-micro"
                style={{ borderColor: 'var(--amber)', color: 'var(--amber)' }}
              >
                <TriangleAlert size={13} aria-hidden="true" className="mt-px shrink-0" />
                <span>{t.share.codeSanitizedNote}</span>
              </p>
            )}

            <div className="mt-3">
              <label htmlFor="share-sdk-code" className="mb-1 block text-micro text-faint">
                {t.share.code}
              </label>
              <textarea
                id="share-sdk-code"
                dir="ltr"
                readOnly
                value={snippet}
                rows={10}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full resize-none overflow-x-auto whitespace-pre rounded-control border border-line bg-surface-2 p-2.5 font-mono text-micro leading-relaxed outline-hidden focus:border-accent-line"
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="font-mono text-micro text-faint">
                  {snippet && t.share.lines(snippetLines)}
                </span>
                <Button variant="primary" onClick={() => void copy(snippet)} disabled={snippet.length === 0}>
                  {copied ? (
                    <>
                      <Check size={13} aria-hidden="true" />
                      {t.share.copied}
                    </>
                  ) : (
                    <>
                      <Copy size={13} aria-hidden="true" />
                      {t.share.copy}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
