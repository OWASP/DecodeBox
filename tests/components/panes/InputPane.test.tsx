// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import * as engine from '../../../src/engine';
import { formatBytes } from '../../../src/engine';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';
import { InputPane, MAX_FILE_BYTES } from '../../../src/components/panes/InputPane';
import { OutputPane } from '../../../src/components/panes/OutputPane';
import { StatusBar } from '../../../src/components/layout/StatusBar';

function mountInputPane() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  return {
    container,
    root,
    render: () => act(() => root.render(<InputPane />)),
    cleanup: (initial: ReturnType<typeof useStore.getState>) => {
      act(() => root.unmount());
      useStore.setState(initial, true);
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    },
  };
}

function makeMockFile(name: string, size: number, arrayBuffer: () => Promise<ArrayBuffer>): File {
  const file = new File(['x'], name, { type: 'application/octet-stream' });
  Object.defineProperty(file, 'size', { value: size });
  Object.defineProperty(file, 'arrayBuffer', { value: arrayBuffer });
  return file;
}

describe('InputPane resilience and memoization', () => {
  it('rejects oversized files from both file picker and drop without reading or clobbering input', async () => {
    const initial = useStore.getState();
    const { container, render, cleanup } = mountInputPane();

    try {
      useStore.setState({ input: 'keep-me', inputEncoding: 'UTF-8', inputFileName: 'existing.txt' });
      await render();

      const arrayBufferSpy = vi.fn().mockResolvedValue(new ArrayBuffer(0));
      const oversized = makeMockFile('huge.bin', MAX_FILE_BYTES + 1, arrayBufferSpy);
      const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [oversized] });

      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      expect(arrayBufferSpy).not.toHaveBeenCalled();
      expect(useStore.getState()).toMatchObject({
        input: 'keep-me',
        inputEncoding: 'UTF-8',
        inputFileName: 'existing.txt',
      });
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        t.input.fileTooLarge(formatBytes(MAX_FILE_BYTES)),
      );
      expect(fileInput.value).toBe('');

      // Clear error by editing, then verify drag-and-drop enforces the same guard.
      const textarea = container.querySelector<HTMLTextAreaElement>('#decodebox-input')!;
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
        setter.call(textarea, 'still-here');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(container.querySelector('[role="alert"]')).toBeNull();

      const dropTarget = textarea.parentElement!;
      await act(async () => {
        const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
        Object.defineProperty(dropEvent, 'dataTransfer', { value: { files: [oversized] } });
        dropTarget.dispatchEvent(dropEvent);
      });

      expect(arrayBufferSpy).not.toHaveBeenCalled();
      expect(useStore.getState().input).toBe('still-here');
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        t.input.fileTooLarge(formatBytes(MAX_FILE_BYTES)),
      );
    } finally {
      cleanup(initial);
    }
  });

  it('keeps existing input intact and resets file input when arrayBuffer fails', async () => {
    const initial = useStore.getState();
    const { container, render, cleanup } = mountInputPane();

    try {
      useStore.setState({ input: 'safe-data', inputEncoding: 'UTF-8', inputFileName: 'old.bin' });
      await render();

      const failingFile = makeMockFile('broken.bin', 16, () =>
        Promise.reject(new Error('disk error')),
      );
      const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [failingFile] });

      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      expect(useStore.getState()).toMatchObject({
        input: 'safe-data',
        inputEncoding: 'UTF-8',
        inputFileName: 'old.bin',
      });
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(t.input.fileReadError);
      expect(fileInput.value).toBe('');
    } finally {
      cleanup(initial);
    }
  });

  it('loads valid files, clears prior errors, and resets file input for re-selection', async () => {
    const initial = useStore.getState();
    const { container, render, cleanup } = mountInputPane();

    try {
      await render();

      const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const oversized = makeMockFile('huge.bin', MAX_FILE_BYTES + 1, vi.fn());
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [oversized] });
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(container.querySelector('[role="alert"]')).not.toBeNull();

      const valid = makeMockFile('ok.bin', 2, async () => new Uint8Array([0x41, 0x42]).buffer);
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [valid] });
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(useStore.getState()).toMatchObject({
        input: 'AB',
        inputEncoding: 'Raw bytes',
        inputFileName: 'ok.bin',
      });
      expect(fileInput.value).toBe('');
    } finally {
      cleanup(initial);
    }
  });

  it('memoizes encodeInput in InputPane and StatusBar across unrelated re-renders', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const encodeSpy = vi.spyOn(engine, 'encodeInput');
    const container = document.createElement('div');
    const root = createRoot(container);
    const initial = useStore.getState();

    try {
      useStore.setState({ input: 'hello\nworld', inputEncoding: 'UTF-8' });
      await act(() =>
        root.render(
          <>
            <InputPane />
            <StatusBar />
          </>,
        ),
      );

      const callsAfterInitial = encodeSpy.mock.calls.length;
      expect(callsAfterInitial).toBeGreaterThanOrEqual(2);

      // Toggling drag state in InputPane and autoBake in StatusBar should not recompute encodeInput.
      const dropTarget = container.querySelector('#decodebox-input')!.parentElement!;
      act(() => {
        dropTarget.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
      });
      act(() => {
        dropTarget.dispatchEvent(new Event('dragleave', { bubbles: true }));
      });
      act(() => {
        useStore.setState({ autoBake: !useStore.getState().autoBake });
      });

      expect(encodeSpy).toHaveBeenCalledTimes(callsAfterInitial);
    } finally {
      act(() => root.unmount());
      useStore.setState(initial, true);
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('accepts a file at the exact MAX_FILE_BYTES boundary', async () => {
    const initial = useStore.getState();
    const { container, render, cleanup } = mountInputPane();

    try {
      await render();
      const arrayBufferSpy = vi.fn().mockResolvedValue(new Uint8Array([0x4f, 0x4b]).buffer);
      const exactFile = makeMockFile('exact.bin', MAX_FILE_BYTES, arrayBufferSpy);
      const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [exactFile] });

      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      expect(arrayBufferSpy).toHaveBeenCalledTimes(1);
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(useStore.getState()).toMatchObject({
        input: 'OK',
        inputEncoding: 'Raw bytes',
        inputFileName: 'exact.bin',
      });
    } finally {
      cleanup(initial);
    }
  });

  it('ignores stale file reads when superseded by another file, manual edit, or clear', async () => {
    const initial = useStore.getState();
    const { container, render, cleanup } = mountInputPane();

    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    try {
      await render();
      const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const textarea = container.querySelector<HTMLTextAreaElement>('#decodebox-input')!;

      // 1. Overlapping file B finishes before A; late resolution from A must be ignored.
      const readA = deferred<ArrayBuffer>();
      const readB = deferred<ArrayBuffer>();
      const fileA = makeMockFile('a.bin', 1, () => readA.promise);
      const fileB = makeMockFile('b.bin', 1, () => readB.promise);

      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileA] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileB] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      await act(async () => {
        readB.resolve(new Uint8Array([0x42]).buffer);
        await readB.promise;
      });
      await act(async () => {
        readA.resolve(new Uint8Array([0x41]).buffer);
        await readA.promise;
      });

      expect(useStore.getState()).toMatchObject({ input: 'B', inputFileName: 'b.bin' });

      // 2. Overlapping file C rejects after file D succeeds; late rejection must not show an error.
      const readC = deferred<ArrayBuffer>();
      const readD = deferred<ArrayBuffer>();
      const fileC = makeMockFile('c.bin', 1, () => readC.promise);
      const fileD = makeMockFile('d.bin', 1, () => readD.promise);

      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileC] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileD] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      await act(async () => {
        readD.resolve(new Uint8Array([0x44]).buffer);
        await readD.promise;
      });
      await act(async () => {
        readC.reject(new Error('late failure'));
        await readC.promise.catch(() => {});
      });

      expect(useStore.getState()).toMatchObject({ input: 'D', inputFileName: 'd.bin' });
      expect(container.querySelector('[role="alert"]')).toBeNull();

      // 3. Manual edit invalidates a pending read.
      const readE = deferred<ArrayBuffer>();
      const fileE = makeMockFile('e.bin', 1, () => readE.promise);
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileE] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      act(() => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
        setter.call(textarea, 'typed-by-user');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      });

      await act(async () => {
        readE.resolve(new Uint8Array([0x45]).buffer);
        await readE.promise;
      });

      expect(useStore.getState().input).toBe('typed-by-user');

      // 4. Clear invalidates a pending read.
      const readF = deferred<ArrayBuffer>();
      const fileF = makeMockFile('f.bin', 1, () => readF.promise);
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileF] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const clearButton = container.querySelector<HTMLButtonElement>(
        `[aria-label="${t.input.clear}"]`,
      )!;
      act(() => {
        clearButton.click();
      });

      await act(async () => {
        readF.reject(new Error('late failure after clear'));
        await readF.promise.catch(() => {});
      });

      expect(useStore.getState()).toMatchObject({ input: '', inputFileName: null });
      expect(container.querySelector('[role="alert"]')).toBeNull();
    } finally {
      cleanup(initial);
    }
  });

  it('ignores pending file reads and clears obsolete alerts when To Input replaces input', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const initial = useStore.getState();

    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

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
        inputEncoding: 'UTF-8',
        inputFileName: 'initial.bin',
      });

      await act(() =>
        root.render(
          <>
            <InputPane />
            <OutputPane />
          </>,
        ),
      );

      const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const toInputButton = container.querySelector<HTMLButtonElement>(
        `[aria-label="${t.output.toInput}"]`,
      )!;

      // 1. Start a deferred read, then click To Input; late resolution must not overwrite output.
      const pendingResolve = deferred<ArrayBuffer>();
      const fileA = makeMockFile('slow.bin', 2, () => pendingResolve.promise);
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileA] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      act(() => {
        toInputButton.click();
      });
      expect(useStore.getState()).toMatchObject({
        input: 'hello',
        inputEncoding: 'UTF-8',
        inputFileName: null,
      });

      await act(async () => {
        pendingResolve.resolve(new Uint8Array([0x5a, 0x5a]).buffer);
        await pendingResolve.promise;
      });
      expect(useStore.getState()).toMatchObject({
        input: 'hello',
        inputEncoding: 'UTF-8',
        inputFileName: null,
      });

      // 2. Show a file error alert, start another deferred read, click To Input, and reject late.
      const oversized = makeMockFile('huge.bin', MAX_FILE_BYTES + 1, vi.fn());
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [oversized] });
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(container.querySelector('[role="alert"]')).not.toBeNull();

      const pendingReject = deferred<ArrayBuffer>();
      const fileB = makeMockFile('broken.bin', 2, () => pendingReject.promise);
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [fileB] });
      act(() => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      act(() => {
        toInputButton.click();
      });
      expect(container.querySelector('[role="alert"]')).toBeNull();

      await act(async () => {
        pendingReject.reject(new Error('late error'));
        await pendingReject.promise.catch(() => {});
      });

      expect(useStore.getState()).toMatchObject({
        input: 'hello',
        inputEncoding: 'UTF-8',
        inputFileName: null,
      });
      expect(container.querySelector('[role="alert"]')).toBeNull();
    } finally {
      act(() => root.unmount());
      useStore.setState(initial, true);
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
