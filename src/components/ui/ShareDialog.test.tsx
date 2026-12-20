// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../engine/operations';
import { t } from '../../i18n/en';
import { useStore } from '../../store/useStore';
import { ShareDialog } from './ShareDialog';

let container: HTMLDivElement;
let root: Root;

function copyButton() {
  return Array.from(container.querySelectorAll('button')).find(
    (btn) => btn.textContent?.includes(t.share.copy) || btn.textContent?.includes(t.share.copied),
  )!;
}

function includeInputCheckbox() {
  return container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function mountShareDialog() {
  act(() => {
    root.render(<ShareDialog />);
  });
  await flushMicrotasks();
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  useStore.setState({
    operations: OPERATIONS,
    steps: [{ uid: 'step-1', opId: 'to-hex', args: [], disabled: false }],
    input: 'hello',
    dialog: 'share',
  });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ShareDialog', () => {
  it('shows copied feedback for 1600ms after writing the share URL to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await mountShareDialog();
    const url = container.querySelector('textarea')!.value;
    expect(url).not.toBe('');

    await act(async () => {
      copyButton().click();
    });

    expect(writeText).toHaveBeenCalledWith(url);
    expect(copyButton().textContent).toContain(t.share.copied);

    act(() => {
      vi.advanceTimersByTime(1599);
    });
    expect(copyButton().textContent).toContain(t.share.copied);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(copyButton().textContent).toContain(t.share.copy);
  });

  it('clears the previous timer when copying again after the URL changes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await mountShareDialog();
    const firstUrl = container.querySelector('textarea')!.value;

    await act(async () => {
      copyButton().click();
    });
    expect(copyButton().textContent).toContain(t.share.copied);

    act(() => {
      vi.advanceTimersByTime(1000);
      includeInputCheckbox().click();
    });
    await flushMicrotasks();

    const secondUrl = container.querySelector('textarea')!.value;
    expect(secondUrl).not.toBe(firstUrl);

    await act(async () => {
      copyButton().click();
    });
    expect(writeText).toHaveBeenLastCalledWith(secondUrl);
    expect(copyButton().textContent).toContain(t.share.copied);

    // At 1600ms from the first copy (600ms after the second), feedback must still be visible.
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(copyButton().textContent).toContain(t.share.copied);

    // At 1600ms from the second copy, feedback resets.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(copyButton().textContent).toContain(t.share.copy);
  });

  it('clears any pending copy timer when unmounted', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await mountShareDialog();
    await act(async () => {
      copyButton().click();
    });
    expect(vi.getTimerCount()).toBe(1);

    act(() => {
      root.unmount();
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not schedule a timer or update state if clipboard write resolves after unmount', async () => {
    let resolveCopy!: () => void;
    const writeText = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveCopy = resolve;
        }),
    );
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await mountShareDialog();
    act(() => {
      copyButton().click();
    });

    act(() => {
      root.unmount();
    });

    await act(async () => {
      resolveCopy();
      await Promise.resolve();
    });

    expect(vi.getTimerCount()).toBe(0);
  });
});
