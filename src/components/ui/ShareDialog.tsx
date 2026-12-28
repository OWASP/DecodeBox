import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, TriangleAlert } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';
import { encodeShare, reviewShare, ShareTooLargeError, shareUrl } from '../../lib/share';
import { findUnmarkedSecrets } from '../../lib/shareFindings';
import { Button } from './primitives';
import { Dialog } from './Dialog';

const LONG_URL = 2000;

export function ShareDialog() {
  const steps = useStore((s) => s.steps);
  const input = useStore((s) => s.input);
  const encoding = useStore((s) => s.inputEncoding);
  const operations = useStore((s) => s.operations);
  const setDialog = useStore((s) => s.setDialog);

  const [includeInput, setIncludeInput] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState('');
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
  const copied = url !== '' && copiedUrl === url;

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

  const copy = async () => {
    const requestId = ++copyRequestId.current;
    const targetUrl = url;
    try {
      await navigator.clipboard.writeText(targetUrl);
      if (!mounted.current || copyRequestId.current !== requestId) return;
      setCopiedUrl(targetUrl);
      if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        copyTimer.current = undefined;
        // A pending or failed retry must not extend the last successful copy's feedback.
        if (mounted.current) setCopiedUrl('');
      }, 1600);
    } catch {
    }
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
          <Button variant="primary" onClick={copy} disabled={url.length === 0}>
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
    </Dialog>
  );
}
