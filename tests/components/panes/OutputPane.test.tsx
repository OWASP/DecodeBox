// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useStore } from '../../../src/store/useStore';
import { OutputPane } from '../../../src/components/panes/OutputPane';

it('shows the original bytes in Hexdump even when the Raw text stays the same', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const store = useStore.getState();
  try {
    await store.loadOperations();
    store.addStep('from-hex');
    store.setInput('c3a9');
    await store.runRecipe();
    await act(() => root.render(<OutputPane />));

    const output = container.querySelector('pre')!;
    expect(output.textContent).toBe('é');
    const tabs = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    act(() => tabs.item(1).click());
    expect(output.textContent).toContain('00000000  c3 a9 ');

    await act(async () => {
      store.setInput('e9');
      await store.runRecipe();
    });
    expect(output.textContent).toContain('00000000  e9 ');
    act(() => tabs.item(0).click());
    expect(output.textContent).toBe('é');
  } finally {
    act(() => root.unmount());
    useStore.setState(store, true);
    vi.unstubAllGlobals();
  }
});
