// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';
import { OutputPane, MAX_HEXDUMP_BYTES } from '../../../src/components/panes/OutputPane';
import { hexdumpOf } from '../../../src/engine';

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

it.each([
  { size: 'small', text: '{"id":9223372036854775807}', pretty: '{\n  "id": 9223372036854775807\n}' },
  { size: 'large', text: '[' + Array(300_000).fill('9007199254740993').join(',') + ']', pretty: undefined },
])('parses $size JSON once and preserves the digits when previewing and copying', async ({ text, pretty }) => {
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
        output: text,
        outputType: 'text',
        byteLength: text.length,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));
    expect(parseSpy).toHaveBeenCalledTimes(1);

    expect(container.querySelector('pre')?.textContent).toBe(pretty ?? text);

    const wrapButton = container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.wrap}"]`)!;
    act(() => wrapButton.click());
    expect(parseSpy).toHaveBeenCalledTimes(1);

    const copyButton = container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copy}"]`)!;
    await act(async () => {
      copyButton.click();
    });
    expect(writeText).toHaveBeenCalledWith(text);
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

it('renders non-Latin1 image-prefix output without throwing in btoa', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'from-charcode', args: [], disabled: false }],
      bakeResult: {
        output: 'GIF8€',
        outputType: 'image',
        byteLength: 7,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));

    const expectedBase64 = btoa(String.fromCharCode(...new TextEncoder().encode('GIF8€')));
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(`data:image/gif;base64,${expectedBase64}`);
    expect(container.textContent).toContain('7 bytes');
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    vi.unstubAllGlobals();
  }
});

it('downloads UTF-8 bytes and displays UTF-8 byte count for multi-byte Unicode output', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let downloadedBlob: Blob | undefined;
  const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
    downloadedBlob = obj as Blob;
    return 'blob:test-utf8';
  });
  const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'from-charcode', args: [], disabled: false }],
      bakeResult: {
        output: '你好',
        outputType: 'text',
        byteLength: 6,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));
    expect(container.textContent).toContain('6 bytes');

    const downloadBtn = container.querySelector<HTMLButtonElement>(
      `[aria-label="${t.output.download}"]`,
    )!;
    act(() => downloadBtn.click());

    expect(downloadedBlob).toBeInstanceOf(Blob);
    const bytes = new Uint8Array(await downloadedBlob!.arrayBuffer());
    expect(Array.from(bytes)).toEqual([0xe4, 0xbd, 0xa0, 0xe5, 0xa5, 0xbd]);
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  }
});

it.each([
  { output: '\xe9', count: '1 byte', expected: [0xe9] },
  { output: '\xc3\xa9', count: '2 bytes', expected: [0xc3, 0xa9] },
])('copies é while preserving $count in the header and download', async ({ output, count, expected }) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  let downloadedBlob: Blob | undefined;
  const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
    downloadedBlob = obj as Blob;
    return 'blob:test-raw';
  });
  const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'from-hex', args: [], disabled: false }],
      bakeResult: {
        output,
        outputType: 'bytes',
        byteLength: output.length,
        durationMs: 1,
        completedOperations: [],
      },
    });

    await act(() => root.render(<OutputPane />));
    expect(container.textContent).toContain(count);
    await act(async () => {
      container.querySelector<HTMLButtonElement>(`[aria-label="${t.output.copy}"]`)!.click();
    });
    expect(writeText).toHaveBeenCalledExactlyOnceWith('é');

    const downloadBtn = container.querySelector<HTMLButtonElement>(
      `[aria-label="${t.output.download}"]`,
    )!;
    act(() => downloadBtn.click());

    expect(downloadedBlob).toBeInstanceOf(Blob);
    const bytes = new Uint8Array(await downloadedBlob!.arrayBuffer());
    expect(Array.from(bytes)).toEqual(expected);
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('keeps .txt extension when downloading short text matching 2- or 3-byte signatures', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let downloadName = '';
  const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-short');
  const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download;
    });

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    for (const sample of ['MZ', 'BM', 'BZh', 'MZ€', 'BM€']) {
      downloadName = '';
      await act(() => {
        useStore.setState({
          steps: [{ uid: 'step-1', opId: 'from-hex', args: [], disabled: false }],
          bakeResult: {
            output: sample,
            outputType: 'text',
            byteLength: new TextEncoder().encode(sample).length,
            durationMs: 1,
            completedOperations: [],
          },
        });
        root.render(<OutputPane />);
      });

      const downloadBtn = container.querySelector<HTMLButtonElement>(
        `[aria-label="${t.output.download}"]`,
      )!;
      act(() => downloadBtn.click());

      expect(downloadName, sample).toBe('decodebox-output.txt');
    }
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('bounds hexdumpOf when maxBytes is provided', () => {
  const input = 'A'.repeat(48);
  expect(hexdumpOf(input, 16).split('\n')).toHaveLength(1);
  expect(hexdumpOf(input).split('\n')).toHaveLength(3);
});

it('bounds Hexdump rendering above MAX_HEXDUMP_BYTES while preserving full Raw and Copy output', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  const container = document.createElement('div');
  const root = createRoot(container);
  const initial = useStore.getState();

  try {
    const exactOutput = 'A'.repeat(MAX_HEXDUMP_BYTES);
    useStore.setState({
      steps: [{ uid: 'step-1', opId: 'to-hex', args: [], disabled: false }],
      bakeResult: {
        output: exactOutput,
        outputType: 'text',
        byteLength: MAX_HEXDUMP_BYTES,
        durationMs: 1,
        completedOperations: [],
      },
    });
    await act(() => root.render(<OutputPane />));

    const tabs = () => container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    act(() => tabs().item(1).click());
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('pre')?.textContent).toContain('0000fff0');

    const justOverOutput = 'A'.repeat(MAX_HEXDUMP_BYTES + 1);
    await act(async () => {
      useStore.setState({
        bakeResult: {
          output: justOverOutput,
          outputType: 'text',
          byteLength: justOverOutput.length,
          durationMs: 1,
          completedOperations: [],
        },
      });
    });

    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      'Showing first 65,536 B of 65,537 B in Hexdump. Use Raw view or Download for the full output.',
    );

    const oversizedOutput = 'A'.repeat(128 * 1024);
    await act(async () => {
      useStore.setState({
        bakeResult: {
          output: oversizedOutput,
          outputType: 'text',
          byteLength: oversizedOutput.length,
          durationMs: 1,
          completedOperations: [],
        },
      });
    });

    const notice = container.querySelector('[role="status"]');
    expect(notice?.textContent).toBe(
      'Showing first 64.0 KB of 128.0 KB in Hexdump. Use Raw view or Download for the full output.',
    );
    const hexText = container.querySelector('pre')?.textContent ?? '';
    expect(hexText).toContain('0000fff0');
    expect(hexText).not.toContain('00010000');

    // Copy and Raw view still preserve the full output.
    const copyButton = container.querySelector<HTMLButtonElement>(
      `[aria-label="${t.output.copy}"]`,
    )!;
    await act(async () => {
      copyButton.click();
    });
    expect(writeText).toHaveBeenCalledWith(oversizedOutput);

    act(() => tabs().item(0).click());
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('pre')?.textContent).toBe(oversizedOutput);
  } finally {
    act(() => root.unmount());
    useStore.setState(initial, true);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
