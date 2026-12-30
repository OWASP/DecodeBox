import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { encodeInput, formatBytes, INPUT_ENCODINGS } from '../../engine';
import { t } from '../../i18n/en';
import { cx } from '../ui/helpers';
import { IconButton } from '../ui/primitives';
import { EntropyStrip } from './EntropyStrip';
import { Pane } from './Pane';

export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export function InputPane() {
  const input = useStore((s) => s.input);
  const fileName = useStore((s) => s.inputFileName);
  const inputEncoding = useStore((s) => s.inputEncoding);
  const inputEpoch = useStore((s) => s.inputEpoch);
  const setInput = useStore((s) => s.setInput);
  const setInputEncoding = useStore((s) => s.setInputEncoding);
  const clearInput = useStore((s) => s.clearInput);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<{ message: string; epoch: number } | null>(null);
  const visibleFileError = fileError && fileError.epoch === inputEpoch ? fileError.message : null;
  const fileInput = useRef<HTMLInputElement>(null);
  const loadRequestId = useRef(0);

  useEffect(
    () => () => {
      loadRequestId.current += 1;
    },
    [],
  );

  const inputBytes = useMemo(
    () => encodeInput(input, inputEncoding).length,
    [input, inputEncoding],
  );
  const inputLines = useMemo(
    () => (input.length > 0 ? input.split('\n').length : 0),
    [input],
  );

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    const requestId = ++loadRequestId.current;
    const startEpoch = useStore.getState().inputEpoch;
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError({ message: t.input.fileTooLarge(formatBytes(MAX_FILE_BYTES)), epoch: startEpoch });
      if (fileInput.current) fileInput.current.value = '';
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (requestId !== loadRequestId.current || useStore.getState().inputEpoch !== startEpoch) {
        return;
      }
      let text = '';
      const chunk = 8192;
      for (let i = 0; i < bytes.length; i += chunk) {
        text += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      setInput(text, 'Raw bytes', file.name);
    } catch {
      if (requestId !== loadRequestId.current || useStore.getState().inputEpoch !== startEpoch) {
        return;
      }
      setFileError({ message: t.input.fileReadError, epoch: startEpoch });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <Pane
      title={t.input.title}
      step={1}
      meta={
        <span className="flex items-center gap-2 font-mono text-micro text-faint">
          <span>{formatBytes(inputBytes)}</span>
          {inputLines > 0 && <span>{t.status.lines(inputLines)}</span>}
        </span>
      }
      actions={
        <>
          <IconButton label={t.input.loadFile} onClick={() => fileInput.current?.click()}>
            <FileUp size={13} aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t.input.clear}
            onClick={() => {
              loadRequestId.current += 1;
              setFileError(null);
              clearInput();
            }}
            disabled={input.length === 0 && !fileName}
          >
            <X size={13} aria-hidden="true" />
          </IconButton>
        </>
      }
    >
      <input
        ref={fileInput}
        type="file"
        className="sr-only"
        onChange={(e) => void loadFile(e.target.files?.[0])}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void loadFile(e.dataTransfer.files[0]);
        }}
        className="relative flex min-h-0 flex-1 flex-col"
      >
        {visibleFileError && (
          <p
            role="alert"
            className="shrink-0 border-b border-line px-3 py-1.5 text-micro"
            style={{ color: 'var(--amber)' }}
          >
            {visibleFileError}
          </p>
        )}
        {fileName && (
          <span className="shrink-0 truncate px-3 font-mono text-micro text-muted" title={fileName}>
            <span className="sr-only">{t.input.loadedFile} </span>
            <bdi>{fileName}</bdi>
          </span>
        )}
        <textarea
          id="decodebox-input"
          value={input}
          onChange={(e) => {
            loadRequestId.current += 1;
            if (fileError) setFileError(null);
            setInput(e.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          aria-label={t.input.title}
          placeholder={t.input.placeholder}
          className={cx(
            'min-h-0 w-full flex-1 resize-none bg-transparent px-3 pb-3 font-mono text-[0.875rem] leading-[1.75] outline-hidden placeholder:text-faint',
            fileName ? 'pt-1' : 'pt-3',
          )}
        />

        {dragging && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-bg/90">
            <span className="rounded-control border border-accent-line bg-accent-soft px-3 py-1.5 font-mono text-micro text-text">
              {t.input.drop}
            </span>
          </div>
        )}

        <EntropyStrip />

        <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-1.5">
          <label htmlFor="input-encoding" className="text-micro text-faint">
            {t.input.encoding}
          </label>
          <select
            id="input-encoding"
            value={inputEncoding}
            title={t.input.encodingHint}
            onChange={(e) => setInputEncoding(e.target.value)}
            className={cx(
              'max-w-[16rem] rounded-control border border-line bg-surface-2 px-2 py-0.5',
              'font-mono text-micro text-muted outline-hidden',
              'focus-visible:border-accent-line',
            )}
          >
            {INPUT_ENCODINGS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

      </div>
    </Pane>
  );
}
