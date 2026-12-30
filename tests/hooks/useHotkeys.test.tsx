// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let root: Root;
let container: HTMLDivElement;

async function mount() {
  vi.resetModules();
  const { useStore } = await import('../../src/store/useStore');
  const { useHotkeys } = await import('../../src/hooks/useHotkeys');
  const { OperationsPane } = await import('../../src/components/panes/OperationsPane');
  const { HelpDialog } = await import('../../src/components/ui/HelpDialog');
  await useStore.getState().loadOperations();
  function App() {
    useHotkeys();
    const dialog = useStore((state) => state.dialog);
    return (
      <>
        <button type="button" data-testid="focus-origin">Focus origin</button>
        <input aria-label="Text entry guard" />
        <div contentEditable aria-label="Editable guard" />
        <OperationsPane />
        {dialog === 'help' && <HelpDialog />}
      </>
    );
  }
  root = createRoot(container);
  await act(() => root.render(<App />));
  return useStore;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('useHotkeys', () => {
  function altHEvent(options: KeyboardEventInit = {}, altGraph = false) {
    const event = new KeyboardEvent('keydown', {
      key: 'h',
      altKey: true,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    vi.spyOn(event, 'getModifierState').mockImplementation((key) => key === 'AltGraph' && altGraph);
    return event;
  }

  it('opens the operations sidebar and focuses search on Ctrl+K', async () => {
    const store = await mount();
    act(() => {
      store.setState({ sidebarOpen: false, activity: 'detection' });
    });

    const event = new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => window.dispatchEvent(event));

    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(event.defaultPrevented).toBe(true);
    expect(store.getState().sidebarOpen).toBe(true);
    expect(store.getState().activity).toBe('operations');
    expect(document.activeElement).toBe(container.querySelector('input[type="search"]'));
  });

  it('opens the operations sidebar and focuses search on Cmd+K', async () => {
    const store = await mount();
    act(() => {
      store.setState({ sidebarOpen: false, activity: 'detection' });
    });

    const event = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => window.dispatchEvent(event));

    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(event.defaultPrevented).toBe(true);
    expect(store.getState().sidebarOpen).toBe(true);
    expect(store.getState().activity).toBe('operations');
    expect(document.activeElement).toBe(container.querySelector('input[type="search"]'));
  });

  it('toggles the sidebar on Ctrl/Cmd+B', async () => {
    const store = await mount();
    act(() => store.setState({ sidebarOpen: true }));

    const event = new KeyboardEvent('keydown', {
      key: 'b',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => window.dispatchEvent(event));

    expect(store.getState().sidebarOpen).toBe(false);
  });

  it('opens Help with Alt+H and Escape closes it and restores focus', async () => {
    const store = await mount();
    const origin = container.querySelector<HTMLButtonElement>('[data-testid="focus-origin"]')!;
    origin.focus();

    const open = altHEvent();
    act(() => window.dispatchEvent(open));

    expect(open.defaultPrevented).toBe(true);
    expect(store.getState().dialog).toBe('help');
    const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();

    act(() => {
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });

    expect(store.getState().dialog).toBeNull();
    expect(document.activeElement).toBe(origin);
  });

  it('ignores Alt+H on repeat, in text entry, with AltGr, and when another dialog is open', async () => {
    const store = await mount();
    const input = container.querySelector<HTMLInputElement>('[aria-label="Text entry guard"]')!;
    const editor = container.querySelector<HTMLElement>('[contenteditable]')!;
    const dispatch = (target: EventTarget, options: KeyboardEventInit, altGraph = false) => {
      const event = altHEvent(options, altGraph);
      act(() => target.dispatchEvent(event));
      expect(event.defaultPrevented).toBe(false);
      expect(store.getState().dialog).toBeNull();
    };

    dispatch(window, { repeat: true });
    dispatch(input, {});
    dispatch(editor, {});
    dispatch(window, { ctrlKey: true, altKey: true });
    dispatch(window, {}, true);
    dispatch(window, { shiftKey: true });
    dispatch(window, { ctrlKey: true });
    dispatch(window, { metaKey: true });

    act(() => store.setState({ dialog: 'share' }));
    const otherDialogEvent = altHEvent();
    act(() => window.dispatchEvent(otherDialogEvent));

    expect(otherDialogEvent.defaultPrevented).toBe(false);
    expect(store.getState().dialog).toBe('share');
  });
});
