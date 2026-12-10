import { Menu } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { t } from '../../i18n/en';

export function MobileHeaderMenu({ children }: { children: ReactNode }) {
  const [initialFocus, setInitialFocus] = useState<'first' | 'last' | null>(null);
  const open = initialFocus !== null;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (initialFocus) menu.current?.querySelector<HTMLElement>(
      initialFocus === 'first' ? '[role="menuitem"]:first-child' : '[role="menuitem"]:last-child',
    )?.focus();
  }, [initialFocus]);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setInitialFocus(null);
    }
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [open]);

  function closeToTrigger() {
    trigger.current?.focus();
    setInitialFocus(null);
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const index = items.indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case 'ArrowDown': items[(index + 1) % items.length]?.focus(); break;
      case 'ArrowUp': items[(index - 1 + items.length) % items.length]?.focus(); break;
      case 'Home': items[0]?.focus(); break;
      case 'End': items.at(-1)?.focus(); break;
      case 'Escape': closeToTrigger(); break;
      case 'Tab':
        if (event.shiftKey) event.preventDefault();
        closeToTrigger();
        return; // Forward Tab continues from the trigger.
      case ' ':
        if (!(event.target instanceof HTMLAnchorElement)) return;
        event.target.click();
        break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div ref={root} className="relative ms-auto shrink-0 sm:ms-0"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setInitialFocus(null);
      }}>
      {/* An explicit tabIndex lets WebKit focus the trigger before its click dismisses the menu. */}
      <button ref={trigger} type="button" tabIndex={0} aria-label={t.header.menu} title={t.header.menu}
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        className="grid size-8 place-items-center rounded-xs text-muted hover:bg-surface-3 hover:text-text"
        onClick={() => setInitialFocus(open ? null : 'first')}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setInitialFocus(event.key === 'ArrowDown' ? 'first' : 'last');
          }
        }}>
        <Menu size={18} aria-hidden="true" />
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label={t.header.menu}
          className="absolute end-0 top-full z-40 mt-1 max-h-[calc(100dvh-3rem)] w-48 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-control border border-line bg-surface p-1 shadow-overlay"
          onKeyDown={navigate} onClick={event => {
            if (event.target instanceof Element && event.target.closest('[role="menuitem"]')) closeToTrigger();
          }}>
          {children}
        </div>
      )}
    </div>
  );
}
