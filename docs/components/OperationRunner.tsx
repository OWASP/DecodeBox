import { useId, useRef, useState, type FormEvent } from 'react';
import type { Arguments } from '../../dist/sdk/decodebox.mjs';
import { ArgumentField } from './ArgumentsForm';
import { CopyButton } from './CopyButton';
import { exampleInput, loadSdk, type Operation, type OperationArg } from './sdk';

interface Props {
  operation: Operation;
  input: string;
  onInputChange: (value: string) => void;
  runLabel: string;
  initialArgs?: OperationArg[];
  modeArgument?: string;
  onSwap?: (output: string, args: OperationArg[]) => void;
}

interface RunResult {
  output: string;
  duration: number;
  args: OperationArg[];
}

export function OperationRunner({ operation, input, onInputChange, runLabel, initialArgs, modeArgument, onSwap }: Props) {
  const id = useId();
  const [args, setArgs] = useState(initialArgs ?? operation.args);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<RunResult>();
  const [error, setError] = useState('');
  const visible = ({ visibleWhen }: OperationArg) =>
    !visibleWhen || args.some((a) => a.name === visibleWhen.name && a.value === visibleWhen.value);
  const values: Arguments = Object.fromEntries(args.filter(visible).map((arg) => [
    arg.name,
    arg.toggleValue === undefined ? arg.value : { value: String(arg.value), format: arg.toggleValue },
  ]));
  const invalid = args.find(arg => visible(arg) && arg.type === 'number' && (
    typeof arg.value !== 'number' || !Number.isFinite(arg.value) ||
    arg.value < (arg.min ?? -Infinity) || arg.value > (arg.max ?? Infinity)
  ));
  const example = [
    'await DecodeBox.ready;',
    ...(file ? [
      'const file = document.querySelector(\'input[type="file"]\')?.files?.[0];',
      'if (!file) throw new Error("Select a file first.");',
      'if (file.size > DecodeBox.capabilities().maxInputLength) throw new Error("File too large.");',
    ] : []),
    'const output = await DecodeBox.executeOperation(',
    '  ' + JSON.stringify(operation.id) + ',',
    '  ' + (file ? 'new Uint8Array(await file.arrayBuffer())' : exampleInput(input)) + (args.length ? ',' : ''),
    ...(args.length ? JSON.stringify(values, null, 2).replaceAll('<', '\\u003c').split('\n').map((line) => '  ' + line) : []),
    ');',
    'console.log(output);',
  ].join('\n');

  async function execute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || invalid || !event.currentTarget.reportValidity()) return;
    running.current = true;
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const sdk = await loadSdk();
      const max = sdk.capabilities().maxInputLength;
      if (file && file.size > max) throw new Error('File exceeds the SDK input limit of ' + max + ' bytes.');
      const value = file ? new Uint8Array(await file.arrayBuffer()) : input;
      const started = performance.now();
      const output = await sdk.executeOperation(operation.id, value, values);
      setResult({ output, duration: performance.now() - started, args });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  return (
    <form onSubmit={(event) => void execute(event)} aria-busy={busy}>
      <fieldset className="sdk-fields" disabled={busy}>
        {!!args.length && <fieldset className="sdk-arguments">
          <legend>Arguments</legend>
          {args.map((arg, index) => visible(arg) && (
            <ArgumentField key={arg.name} argument={arg} fixed={arg.name === modeArgument}
              defaultValue={operation.args[index]!.value} onChange={(next) => {
                setArgs((current) => current.map((value, i) => i === index ? next : value));
                setResult(undefined);
                setError('');
              }} />
          ))}
        </fieldset>}
        <div className="sdk-grid">
          <div className="sdk-panel">
            <label htmlFor={id + '-input'}>Input</label>
            <textarea id={id + '-input'} name="input" value={input} rows={7} disabled={!!file}
              onChange={(event) => { onInputChange(event.currentTarget.value); setResult(undefined); setError(''); }} />
            <div className="sdk-actions">
              {!file && <CopyButton text={input} label="Copy input" />}
              <label className="sdk-file">
                Use a file
                <input ref={fileInput} type="file" onChange={(event) => {
                  setFile(event.currentTarget.files?.[0]);
                  setResult(undefined);
                  setError('');
                }} />
              </label>
            </div>
            {file && <button type="button" onClick={() => {
              if (fileInput.current) fileInput.current.value = '';
              setFile(undefined);
              setResult(undefined);
              setError('');
            }}>Clear file</button>}
          </div>
          <div className="sdk-panel">
            <label htmlFor={id + '-output'}>Output</label>
            <textarea id={id + '-output'} value={result?.output ?? ''} rows={7} readOnly />
            <div className="sdk-actions">
              {result && <CopyButton text={result.output} label="Copy output" />}
              {result && onSwap && <button type="button" onClick={() => onSwap(result.output, result.args)}>
                Swap
              </button>}
            </div>
          </div>
        </div>
        <div className="sdk-actions">
          <button className="sdk-primary" type="submit">{runLabel}</button>
          <span role="status">{busy ? 'Running…' : result ? result.duration.toFixed(1) + ' ms' : ''}</span>
        </div>
      </fieldset>
      {error && <p className="sdk-error" role="alert">{error}</p>}
      <details className="sdk-example">
        <summary>JavaScript example</summary>
        {invalid ? <p>Enter a valid number for {invalid.name}.</p> : <>
          <pre className="sdk-code">{example}</pre>
          <CopyButton text={example} label="Copy JavaScript" />
        </>}
      </details>
    </form>
  );
}
