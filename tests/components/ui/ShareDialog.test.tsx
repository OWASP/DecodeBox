// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../../src/engine/operations';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';
import { ShareDialog } from '../../../src/components/ui/ShareDialog';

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

const realSetTimeout = globalThis.setTimeout;

async function waitForUrl(previous = '') {
  for (let i = 0; i < 100; i++) {
    const value = container.querySelector('textarea')?.value ?? '';
    const button = copyButton();
    if (value !== '' && value !== previous && button && !button.disabled) return value;
    await act(async () => {
      await new Promise<void>((resolve) => realSetTimeout(resolve, 5));
    });
  }
  throw new Error(`Timed out waiting for share URL to update from "${previous}"`);
}

async function mountShareDialog() {
  act(() => {
    root.render(<ShareDialog />);
  });
  await waitForUrl();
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

    const secondUrl = await waitForUrl(firstUrl);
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

  it.each(['rejected', 'pending'] as const)(
    'expires the original feedback when a same-URL retry is %s',
    async (outcome) => {
      let resolveRetry!: () => void;
      const retry = new Promise<void>((resolve) => {
        resolveRetry = resolve;
      });
      const writeText = vi.fn<(url: string) => Promise<void>>().mockResolvedValueOnce(undefined);
      if (outcome === 'rejected') writeText.mockRejectedValueOnce(new Error('Clipboard unavailable'));
      else writeText.mockReturnValueOnce(retry);
      vi.stubGlobal('navigator', { clipboard: { writeText } });

      await mountShareDialog();
      await act(async () => {
        copyButton().click();
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      await act(async () => {
        copyButton().click();
      });
      expect(writeText).toHaveBeenCalledTimes(2);

      act(() => {
        vi.advanceTimersByTime(599);
      });
      expect(copyButton().textContent).toContain(t.share.copied);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(copyButton().textContent).toContain(t.share.copy);
      expect(vi.getTimerCount()).toBe(0);

      if (outcome === 'pending') {
        await act(async () => {
          resolveRetry();
        });
        expect(copyButton().textContent).toContain(t.share.copied);
        act(() => {
          vi.advanceTimersByTime(1600);
        });
        expect(copyButton().textContent).toContain(t.share.copy);
      }
    },
  );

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

  it('ignores older clipboard writes that resolve out of order', async () => {
    const resolvers: Array<() => void> = [];
    const writeText = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await mountShareDialog();
    const firstUrl = container.querySelector('textarea')!.value;

    act(() => {
      copyButton().click();
    });

    act(() => {
      includeInputCheckbox().click();
    });
    const secondUrl = await waitForUrl(firstUrl);

    act(() => {
      copyButton().click();
    });
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenNthCalledWith(1, firstUrl);
    expect(writeText).toHaveBeenNthCalledWith(2, secondUrl);

    // Newer copy resolves first.
    await act(async () => {
      resolvers[1]!();
      await Promise.resolve();
    });
    expect(copyButton().textContent).toContain(t.share.copied);

    // Advance partway through the newer timer, then resolve the older copy out of order.
    act(() => {
      vi.advanceTimersByTime(800);
    });
    await act(async () => {
      resolvers[0]!();
      await Promise.resolve();
    });
    expect(copyButton().textContent).toContain(t.share.copied);

    // The newer timer should still expire at 1600ms without being reset by the stale write.
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(copyButton().textContent).toContain(t.share.copy);
  });
});

it('restores the shared byte in a fresh UTF-8 session and leaves recipe-only input alone', async () => {
  useStore.setState({ input: 'é', inputEncoding: 'Raw bytes' });
  await mountShareDialog();
  const recipeOnly = await waitForUrl();
  act(() => includeInputCheckbox().click());
  const withInput = await waitForUrl(recipeOnly);
  act(() => root.render(null));

  useStore.setState({ input: 'local', inputEncoding: 'UTF-8', steps: [], savedRecipesReady: true });
  location.hash = new URL(recipeOnly).hash;
  await useStore.getState().restoreFromUrl();
  expect(useStore.getState()).toMatchObject({ input: 'local', inputEncoding: 'UTF-8' });

  location.hash = new URL(withInput).hash;
  await useStore.getState().restoreFromUrl();
  await useStore.getState().runRecipe();
  expect(useStore.getState().bakeResult?.output).toBe('e9');
  expect(useStore.getState().inputEncoding).toBe('Raw bytes');
  location.hash = '';
});
