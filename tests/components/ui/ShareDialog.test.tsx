// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../../src/engine/operations';
import * as share from '../../../src/lib/share';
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
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ShareDialog', () => {
  it('keeps the removal hint across forwards until the recipient edits the key', async () => {
    const op = OPERATIONS.find((o) => o.id === 'fernet-encrypt')!;
    const key = op.args[0]!;
    const args = [{ ...key, value: 'synthetic' }, { ...op.args[1]!, value: 12345 }];
    let steps: share.DecodedShare['steps'] = [{ uid: 'step', opId: op.id, args, disabled: true }];
    const remove = share.reviewShare(steps, OPERATIONS);
    for (let i = 0; i < 3; i++) {
      const link = await share.encodeShare(steps, OPERATIONS, undefined, i === 0 ? remove : undefined);
      steps = (await share.decodeShare(link, OPERATIONS))!.steps;
      expect(steps).toMatchObject([{
        disabled: true,
        args: [{ value: '', hint: t.share.removed }, { value: 12345 }],
      }]);
    }

    const initial = useStore.getState();
    useStore.setState({ steps, autoBake: false });
    try {
      initial.updateArg(steps[0]!.uid, 'Key', { value: 'replacement' });
      expect(share.reviewShare(useStore.getState().steps, OPERATIONS).size).toBe(1);
      initial.updateArg(steps[0]!.uid, 'Key', { value: '' });
      expect(useStore.getState().steps[0]!.args[0]!.hint).toBe(key.hint);
      act(() => root.render(<ShareDialog />));
      const link = await waitForUrl();
      expect((await share.decodeShare(new URL(link).hash, OPERATIONS))!.steps[0]!.args[0]).toEqual(key);
    } finally {
      act(() => useStore.setState(initial));
    }
  });

  it('waits for review before encoding and lets the user cancel without copying', () => {
    const encode = vi.spyOn(share, 'encodeShare');
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const steps = ['a', 'b'].map((uid) => ({
      uid, opId: 'aes-decrypt', disabled: uid === 'b',
      args: [{ name: 'Key', type: 'string' as const, value: 'synthetic-λ' }],
    }));
    useStore.setState({ steps });
    act(() => root.render(<ShareDialog />));

    expect(encode).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('synthetic-λ');
    expect(Array.from(container.querySelectorAll('li'), (li) => li.textContent)).toEqual([
      '1. AES Decrypt — Key',
      '2. AES Decrypt — Key',
    ]);
    act(() => container.querySelectorAll('button').forEach((button) => {
      if (button.textContent === t.share.cancel) button.click();
    }));
    expect(useStore.getState().dialog).toBeNull();
    expect(useStore.getState().steps).toBe(steps);
    expect(writeText).not.toHaveBeenCalled();
    expect(encode).not.toHaveBeenCalled();
  });

  it('reviews and removes credentials in short and long unmarked fields up to the end of the value', async () => {
    // Built at runtime so secret scanners do not see a key-shaped literal.
    const secret = 'AKIA' + 'IOSFODNN7EXAMPLE';
    const encode = vi.spyOn(share, 'encodeShare');
    const notes = 'note '.repeat(3500);
    const steps = [secret, notes + secret, notes].map((value, i) => ({
      uid: String(i), opId: 'find-replace', disabled: i === 1,
      args: [{ name: 'Replace', type: 'string' as const, value }],
    }));
    useStore.setState({ steps });
    act(() => root.render(<ShareDialog />));
    expect(Array.from(container.querySelectorAll('li'), (li) => li.textContent)).toEqual([
      '1. Find / Replace — Replace',
      '2. Find / Replace — Replace',
    ]);
    expect(container.textContent).not.toContain(secret);
    expect(encode).not.toHaveBeenCalled();

    const approve = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === t.share.sanitize,
    );
    act(() => approve!.click());
    const link = await waitForUrl();
    const restored = await share.decodeShare(new URL(link).hash, OPERATIONS);
    const values = restored?.steps.map((s) => s.args.find((a) => a.name === 'Replace')?.value);
    expect(values).toEqual(['', '', notes]);
    expect(steps[1]!.args[0]!.value).toBe(notes + secret);
  });

  it('requires review for a pattern finding alone', () => {
    const review = share.reviewShare;
    vi.spyOn(share, 'reviewShare').mockImplementation((steps, operations) =>
      review(steps, operations, [{ stepId: 'a', argumentId: 'Replace' }]),
    );
    const encode = vi.spyOn(share, 'encodeShare');
    useStore.setState({
      steps: [{
        uid: 'a', opId: 'find-replace', disabled: true,
        args: [{ name: 'Replace', type: 'string', value: 'fixture' }],
      }],
    });
    act(() => root.render(<ShareDialog />));
    expect(container.querySelector('li')?.textContent).toBe('1. Find / Replace — Replace');
    expect(container.textContent).not.toContain('fixture');
    expect(encode).not.toHaveBeenCalled();
  });

  it('shares only the reviewed copy and requires new approval after an edit', async () => {
    const step = {
      uid: 'a', opId: 'aes-decrypt', disabled: true,
      args: [{ name: 'Key', type: 'string' as const, value: 'synthetic' }],
    };
    useStore.setState({ steps: [step] });
    act(() => root.render(<ShareDialog />));
    const approve = () => Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === t.share.sanitize,
    );
    expect(approve()).toBeDefined();
    approve()!.focus();
    act(() => approve()!.click());
    expect(container.contains(document.activeElement)).toBe(true);
    const link = await waitForUrl();
    const restored = await share.decodeShare(new URL(link).hash, OPERATIONS);
    expect(restored?.steps[0]?.args[0]?.value).toBe('');
    expect(restored?.input).toBeUndefined();
    expect(step.args[0]?.value).toBe('synthetic');

    act(() => useStore.setState({ steps: [{ ...step, disabled: false }] }));
    expect(approve()).toBeDefined();
    expect(container.querySelector('textarea')).toBeNull();
  });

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

  it('switches between Share link and SDK code tabs via click and keyboard and copies the ESM snippet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const toBaseOp = OPERATIONS.find((o) => o.id === 'to-base')!;
    const xorOp = OPERATIONS.find((o) => o.id === 'xor')!;
    useStore.setState({
      steps: [
        { uid: 's1', opId: 'url-decode', args: [], disabled: false },
        {
          uid: 's2',
          opId: 'to-base',
          args: toBaseOp.args.map((a) => (a.name === 'Radix' ? { ...a, value: 16 } : { ...a })),
          disabled: false,
        },
        {
          uid: 's3',
          opId: 'xor',
          args: xorOp.args.map((a) =>
            a.name === 'Key' ? { ...a, value: '', toggleValue: 'UTF-8' } : { ...a },
          ),
          disabled: false,
        },
      ],
      input: 'secret-live-input-never-embedded',
      inputEncoding: 'Raw bytes',
    });

    await mountShareDialog();

    const linkTab = container.querySelector<HTMLButtonElement>('#share-tab-link')!;
    const codeTab = container.querySelector<HTMLButtonElement>('#share-tab-code')!;
    expect(linkTab.getAttribute('aria-selected')).toBe('true');
    expect(codeTab.getAttribute('aria-selected')).toBe('false');

    // Keyboard ArrowRight switches to SDK code and moves focus.
    act(() => {
      linkTab.focus();
      linkTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(codeTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(codeTab);

    const codeArea = container.querySelector<HTMLTextAreaElement>('#share-sdk-code')!;
    expect(codeArea.value).toContain('import DecodeBox from "./sdk/decodebox.mjs";');
    expect(codeArea.value).toContain('await DecodeBox.bake(input, steps);');
    expect(codeArea.value).toContain('"Radix": 16');
    expect(codeArea.value).toContain('"format": "UTF-8"');
    expect(codeArea.value).toContain('Workbench input encoding: Raw bytes');
    expect(codeArea.value).not.toContain('secret-live-input-never-embedded');
    expect(container.textContent).not.toContain(t.share.codeSanitizedNote);

    await act(async () => {
      copyButton().click();
    });
    expect(writeText).toHaveBeenCalledWith(codeArea.value);
    expect(copyButton().textContent).toContain(t.share.copied);

    // Switching back to Share link via ArrowLeft shows Copy (not stale Copied from code tab).
    act(() => {
      codeTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(linkTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(linkTab);
    expect(copyButton().textContent).toContain(t.share.copy);

    // Returning via End key still shows Copied until the 1600ms timer expires.
    act(() => {
      linkTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    });
    expect(codeTab.getAttribute('aria-selected')).toBe('true');
    expect(copyButton().textContent).toContain(t.share.copied);
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(copyButton().textContent).toContain(t.share.copy);
  });

  it('gates SDK code behind sensitive-argument review and strips flagged secrets after approval', async () => {
    const aesOp = OPERATIONS.find((o) => o.id === 'aes-decrypt')!;
    const findReplaceOp = OPERATIONS.find((o) => o.id === 'find-replace')!;
    // Synthetic AWS-shaped key built at runtime so secret scanners ignore fixtures.
    const unmarkedToken = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const aesKey = '00112233445566778899aabbccddeeff';

    useStore.setState({
      steps: [
        {
          uid: 's1',
          opId: 'aes-decrypt',
          args: aesOp.args.map((a) =>
            a.name === 'Key' ? { ...a, value: aesKey, toggleValue: 'UTF-8' } : { ...a },
          ),
          disabled: false,
        },
        {
          uid: 's2',
          opId: 'find-replace',
          args: findReplaceOp.args.map((a) =>
            a.name === 'Find' ? { ...a, value: unmarkedToken } : { ...a },
          ),
          disabled: false,
        },
      ],
    });

    act(() => {
      root.render(<ShareDialog />);
    });

    // Review gate blocks both tabs and never exposes secrets.
    expect(container.querySelector('#share-tab-code')).toBeNull();
    expect(container.textContent).not.toContain(aesKey);
    expect(container.textContent).not.toContain(unmarkedToken);

    const approve = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.textContent === t.share.sanitize,
    )!;
    act(() => {
      approve.click();
    });
    await waitForUrl();

    act(() => {
      container.querySelector<HTMLButtonElement>('#share-tab-code')!.click();
    });

    const codeArea = container.querySelector<HTMLTextAreaElement>('#share-sdk-code')!;
    expect(codeArea.value).not.toContain(aesKey);
    expect(codeArea.value).not.toContain(unmarkedToken);
    expect(codeArea.value).toContain('"format": "UTF-8"');
    expect(container.textContent).toContain(t.share.codeSanitizedNote);
  });

  it('keeps both tabpanel containers mounted so aria-controls always resolves with only the active panel visible', async () => {
    await mountShareDialog();

    const linkTab = container.querySelector<HTMLButtonElement>('#share-tab-link')!;
    const codeTab = container.querySelector<HTMLButtonElement>('#share-tab-code')!;
    const linkControls = linkTab.getAttribute('aria-controls');
    const codeControls = codeTab.getAttribute('aria-controls');
    expect(linkControls).toBe('share-panel-link');
    expect(codeControls).toBe('share-panel-code');

    const linkPanelBefore = container.querySelector<HTMLElement>(`#${linkControls}`);
    const codePanelBefore = container.querySelector<HTMLElement>(`#${codeControls}`);
    expect(linkPanelBefore?.getAttribute('role')).toBe('tabpanel');
    expect(codePanelBefore?.getAttribute('role')).toBe('tabpanel');
    expect(linkPanelBefore?.hidden).toBe(false);
    expect(linkPanelBefore?.querySelector('#share-url')).not.toBeNull();
    expect(codePanelBefore?.hidden).toBe(true);
    expect(codePanelBefore?.childElementCount).toBe(0);

    act(() => {
      codeTab.click();
    });

    const linkPanelAfter = container.querySelector<HTMLElement>(`#${linkControls}`);
    const codePanelAfter = container.querySelector<HTMLElement>(`#${codeControls}`);
    expect(linkPanelAfter?.getAttribute('role')).toBe('tabpanel');
    expect(codePanelAfter?.getAttribute('role')).toBe('tabpanel');
    expect(linkPanelAfter?.hidden).toBe(true);
    expect(linkPanelAfter?.childElementCount).toBe(0);
    expect(codePanelAfter?.hidden).toBe(false);
    expect(codePanelAfter?.querySelector('#share-sdk-code')).not.toBeNull();
  });
});

it.each([['é', 'e9'], ['', '']])('restores included input "%s" and its encoding only when shared', async (input, hex) => {
  useStore.setState({ input, inputEncoding: 'Raw bytes' });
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
  expect(useStore.getState().bakeResult?.output).toBe(hex);
  expect(useStore.getState()).toMatchObject({ input, inputEncoding: 'Raw bytes' });
  location.hash = '';
});
