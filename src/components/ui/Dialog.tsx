import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './primitives';

interface Props {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel: string;
}

const FOCUSABLE_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]';

const openDialogs: symbol[] = [];

function isFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') || el.matches(':disabled')) return false;
  if (el.matches('button, input, select, textarea')) {
    const disabledFieldset = el.closest('fieldset[disabled]');
    if (disabledFieldset) {
      const firstLegend = disabledFieldset.querySelector(':scope > legend');
      if (!firstLegend || !firstLegend.contains(el)) return false;
    }
  }
  const rawTabIndex = el.getAttribute('tabindex');
  if (rawTabIndex !== null) {
    const parsed = Number.parseInt(rawTabIndex, 10);
    if (!Number.isNaN(parsed) && parsed < 0) return false;
  }
  if (el.tabIndex < 0) return false;
  if (el.hidden || el.closest('[hidden], [inert]') !== null) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return true;
}

function getFocusable(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isFocusable);
}

export function Dialog({ title, subtitle, onClose, children, closeLabel }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const id = Symbol('dialog');
    openDialogs.push(id);
    restoreTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    getFocusable(panel.current)[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== id) return;
      if (event.defaultPrevented || event.isComposing) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;

      const container = panel.current;
      if (!container) return;
      const focusable = getFocusable(container);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (!active || !container.contains(active) || !focusable.includes(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const index = openDialogs.indexOf(id);
      if (index !== -1) openDialogs.splice(index, 1);
      if (restoreTo.current?.isConnected) restoreTo.current.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center px-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label={closeLabel}
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
      />

      <div
        ref={panel}
        className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col rounded-card border border-line bg-surface shadow-overlay"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-3">
          <div>
            <h2 className="font-brand text-xs2 font-semibold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-micro text-faint">{subtitle}</p>}
          </div>
          <IconButton label={closeLabel} onClick={onClose}>
            <X size={15} aria-hidden="true" />
          </IconButton>
        </header>

        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
