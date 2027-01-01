// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '../../../src/components/ui/Dialog';
import { RecipeLibrary } from '../../../src/components/ui/RecipeLibrary';
import { OPERATIONS } from '../../../src/engine/operations';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function pressKey(
  key: string,
  options: KeyboardEventInit = {},
  target: EventTarget = document.activeElement ?? document.body,
) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe('Dialog', () => {
  it('closes on Escape and restores focus to the opener even when focus is on document.body', () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" data-testid="opener" onClick={() => setOpen(true)}>
            Open
          </button>
          {open && (
            <Dialog title="Test dialog" closeLabel="Close" onClose={() => setOpen(false)}>
              <p>Static text</p>
              <button type="button" data-testid="action">Action</button>
            </Dialog>
          )}
        </>
      );
    }

    act(() => root.render(<Harness />));
    const opener = container.querySelector<HTMLButtonElement>('[data-testid="opener"]')!;
    opener.focus();
    act(() => opener.click());

    const closeBtn = container.querySelector<HTMLButtonElement>('header button[aria-label="Close"]')!;
    expect(document.activeElement).toBe(closeBtn);

    // Simulate focus falling back to document.body (e.g., clicking non-interactive text).
    act(() => closeBtn.blur());
    expect(document.activeElement).toBe(document.body);

    const event = pressKey('Escape', {}, document.body);
    expect(event.defaultPrevented).toBe(true);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes only the active (topmost) dialog on Escape when dialogs are stacked', () => {
    function StackedHarness() {
      const [outer, setOuter] = useState(false);
      const [inner, setInner] = useState(false);
      return (
        <>
          <button type="button" data-testid="open-outer" onClick={() => setOuter(true)}>
            Open outer
          </button>
          {outer && (
            <Dialog title="Outer" closeLabel="Close outer" onClose={() => setOuter(false)}>
              <button type="button" data-testid="open-inner" onClick={() => setInner(true)}>
                Open inner
              </button>
            </Dialog>
          )}
          {inner && (
            <Dialog title="Inner" closeLabel="Close inner" onClose={() => setInner(false)}>
              <button type="button" data-testid="inner-action">Inner action</button>
            </Dialog>
          )}
        </>
      );
    }

    act(() => root.render(<StackedHarness />));
    const openOuter = container.querySelector<HTMLButtonElement>('[data-testid="open-outer"]')!;
    openOuter.focus();
    act(() => openOuter.click());

    const openInner = container.querySelector<HTMLButtonElement>('[data-testid="open-inner"]')!;
    openInner.focus();
    act(() => openInner.click());

    expect(container.querySelectorAll('[role="dialog"]').length).toBe(2);

    pressKey('Escape', {}, document.body);
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(1);
    expect(container.querySelector('[aria-label="Outer"]')).not.toBeNull();
    expect(document.activeElement).toBe(openInner);

    pressKey('Escape', {}, document.body);
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(0);
    expect(document.activeElement).toBe(openOuter);
  });

  it('traps Tab and Shift+Tab inside the panel and recovers when focus is outside the panel', () => {
    act(() => {
      root.render(
        <>
          <button type="button" data-testid="outside">Outside</button>
          <Dialog title="Trap" closeLabel="Close" onClose={() => undefined}>
            <input aria-label="Middle input" />
            <button type="button" data-testid="last">Last</button>
          </Dialog>
        </>,
      );
    });

    const outside = container.querySelector<HTMLButtonElement>('[data-testid="outside"]')!;
    const closeBtn = container.querySelector<HTMLButtonElement>('header button[aria-label="Close"]')!;
    const lastBtn = container.querySelector<HTMLButtonElement>('[data-testid="last"]')!;

    // Wrap from first -> last on Shift+Tab.
    closeBtn.focus();
    const wrapBack = pressKey('Tab', { shiftKey: true }, closeBtn);
    expect(wrapBack.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastBtn);

    // Wrap from last -> first on Tab.
    const wrapForward = pressKey('Tab', {}, lastBtn);
    expect(wrapForward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    // Recover from outside element on Tab -> first.
    outside.focus();
    expect(document.activeElement).toBe(outside);
    const recoverForward = pressKey('Tab', {}, outside);
    expect(recoverForward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    // Recover from outside element on Shift+Tab -> last.
    outside.focus();
    const recoverBack = pressKey('Tab', { shiftKey: true }, outside);
    expect(recoverBack.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastBtn);

    // Recover from document.body on Tab and Shift+Tab.
    act(() => lastBtn.blur());
    expect(document.activeElement).toBe(document.body);
    pressKey('Tab', {}, document.body);
    expect(document.activeElement).toBe(closeBtn);

    act(() => closeBtn.blur());
    expect(document.activeElement).toBe(document.body);
    pressKey('Tab', { shiftKey: true }, document.body);
    expect(document.activeElement).toBe(lastBtn);
  });

  it('skips disabled controls, negative tabindex elements, and hidden controls even when another selector matches', () => {
    act(() => {
      root.render(
        <Dialog title="Filter" closeLabel="Close" onClose={() => undefined}>
          <button type="button" disabled data-testid="disabled-btn">Disabled</button>
          <input disabled aria-label="Disabled input" />
          <select aria-label="Valid select">
            <option value="a">A</option>
          </select>
          <a href="#valid" data-testid="valid-link">Valid link</a>
          <button type="button" tabIndex={-1} data-testid="neg-btn">Negative button</button>
          <a href="#skip" tabIndex={-1} data-testid="neg-link">Negative link</a>
          <input type="text" tabIndex={-2} aria-label="Negative input" />
          <div tabIndex={-1} data-testid="neg-div">Negative div</div>
          <select disabled aria-label="Disabled select">
            <option value="b">B</option>
          </select>
          <fieldset disabled>
            <input aria-label="Fieldset disabled input" />
            <button type="button">Fieldset disabled button</button>
          </fieldset>
          <div hidden>
            <button type="button">Hidden button</button>
          </div>
        </Dialog>,
      );
    });

    const closeBtn = container.querySelector<HTMLButtonElement>('header button[aria-label="Close"]')!;
    const validLink = container.querySelector<HTMLAnchorElement>('[data-testid="valid-link"]')!;

    // Close button is the first focusable; validLink is the last (all trailing controls are skipped).
    expect(document.activeElement).toBe(closeBtn);

    pressKey('Tab', { shiftKey: true }, closeBtn);
    expect(document.activeElement).toBe(validLink);

    pressKey('Tab', {}, validLink);
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from outside skips all trailing disabled/negative-tabindex/hidden elements.
    act(() => closeBtn.blur());
    pressKey('Tab', { shiftKey: true }, document.body);
    expect(document.activeElement).toBe(validLink);
  });

  it('keeps Tab, Shift+Tab, Escape, and opener focus restoration working after deleting the focused recipe', () => {
    useStore.setState({
      operations: OPERATIONS,
      steps: [],
      chain: [],
      savedRecipes: [],
      savedRecipesReady: true,
      dialog: null,
    });
    expect(
      useStore.getState().saveCurrentRecipe('Alpha recipe', [
        { uid: 's-1', opId: 'to-hex', args: [], disabled: false },
      ]),
    ).toBe(true);
    expect(
      useStore.getState().saveCurrentRecipe('Beta recipe', [
        { uid: 's-2', opId: 'to-base64', args: [], disabled: false },
      ]),
    ).toBe(true);

    function LibraryHarness() {
      const dialog = useStore((s) => s.dialog);
      const setDialog = useStore((s) => s.setDialog);
      return (
        <>
          <button type="button" data-testid="library-opener" onClick={() => setDialog('library')}>
            Saved Recipes
          </button>
          {dialog === 'library' && <RecipeLibrary />}
        </>
      );
    }

    act(() => root.render(<LibraryHarness />));
    const opener = container.querySelector<HTMLButtonElement>('[data-testid="library-opener"]')!;
    opener.focus();
    act(() => opener.click());

    const deleteAlpha = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${t.library.remove('Alpha recipe')}"]`,
    )!;
    deleteAlpha.focus();
    expect(document.activeElement).toBe(deleteAlpha);

    // Deleting the focused recipe unmounts the button and drops focus to document.body.
    act(() => deleteAlpha.click());
    expect(useStore.getState().savedRecipes.map((r) => r.name)).toEqual(['Beta recipe']);
    expect(document.activeElement).toBe(document.body);

    const closeBtn = container.querySelector<HTMLButtonElement>(
      `header button[aria-label="${t.common.close}"]`,
    )!;
    const deleteBeta = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${t.library.remove('Beta recipe')}"]`,
    )!;

    // Tab recovers into the first focusable element inside the dialog.
    pressKey('Tab', {}, document.body);
    expect(document.activeElement).toBe(closeBtn);

    // Deleting the second focused recipe also drops focus to document.body.
    deleteBeta.focus();
    act(() => deleteBeta.click());
    expect(useStore.getState().savedRecipes).toEqual([]);
    expect(document.activeElement).toBe(document.body);

    // Shift+Tab recovers into the last focusable element inside the dialog.
    pressKey('Tab', { shiftKey: true }, document.body);
    expect(container.querySelector('[role="dialog"]')?.contains(document.activeElement)).toBe(true);

    // Drop focus to body again and press Escape -> closes dialog and returns focus to opener.
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(document.activeElement).toBe(document.body);
    pressKey('Escape', {}, document.body);
    expect(useStore.getState().dialog).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
