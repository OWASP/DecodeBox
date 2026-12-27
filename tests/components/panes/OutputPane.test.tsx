// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { t } from '../../../src/i18n/en';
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

it('parses JSON once and does not re-parse when toggling wrap or copying', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const parseSpy = vi.spyOn(JSON, 'parse');

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'to-hex', args: [], disabled: false }],
      bakeResult: {
        output: '{"id":9223372036854775807}',
        outputType: 'text',
        byteLength: 26,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));
    expect(parseSpy).toHaveBeenCalledTimes(1);

    expect(container.querySelector('pre')?.textContent).toContain('9223372036854775807');

    const wrapButton = container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.wrap}"]`)!;
    act(() => wrapButton.click());
    expect(parseSpy).toHaveBeenCalledTimes(1);

    const copyButton = container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copy}"]`)!;
    await act(async () => {
      copyButton.click();
    });
    expect(writeText).toHaveBeenCalledWith('{"id":9223372036854775807}');
    expect(parseSpy).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    parseSpy.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('resets the copy timer on repeated copies and cleans up on unmount', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'to-hex', args: [], disabled: false }],
      bakeResult: {
        output: 'hello',
        outputType: 'text',
        byteLength: 5,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));

    const copyBtn = () => container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copy}"]`)!;
    const copiedBtn = () => container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copied}"]`);

    await act(async () => {
      copyBtn().click();
    });
    expect(copiedBtn()).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {
      copiedBtn()!.click();
    });
    expect(copiedBtn()).not.toBeNull();

    // At 1600ms after the first copy (600ms after the second), copied state must remain active.
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(copiedBtn()).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(copiedBtn()).toBeNull();

    // Trigger copy and unmount before timer fires; pending timer must be cleared.
    await act(async () => {
      copyBtn().click();
    });
    expect(vi.getTimerCount()).toBe(1);

    act(() => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    useStore.setState(initial, true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('expires previous copied feedback even when a subsequent copy remains pending', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  let resolveSecond!: () => void;
  const writeText = vi
    .fn<() => Promise<void>>()
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSecond = resolve;
        }),
    );
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'to-hex', args: [], disabled: false }],
      bakeResult: {
        output: 'hello',
        outputType: 'text',
        byteLength: 5,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));

    const copyBtn = () => container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copy}"]`)!;
    const copiedBtn = () => container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copied}"]`);

    await act(async () => {
      copyBtn().click();
    });
    expect(copiedBtn()).not.toBeNull();

    // Start a second clipboard write that remains pending across the 1600ms window.
    act(() => {
      copiedBtn()!.click();
    });

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(copiedBtn()).toBeNull();

    // When the pending second write resolves afterward, feedback appears for 1600ms.
    await act(async () => {
      resolveSecond();
      await Promise.resolve();
    });
    expect(copiedBtn()).not.toBeNull();
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
