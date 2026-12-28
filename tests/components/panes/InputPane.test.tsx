// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import * as engine from '../../../src/engine';
import { formatBytes } from '../../../src/engine';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';
import { InputPane, MAX_FILE_BYTES } from '../../../src/components/panes/InputPane';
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
});
