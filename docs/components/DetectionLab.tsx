import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { CopyButton } from './CopyButton';
import { exampleInput, loadSdk } from './sdk';

type Sdk = Awaited<ReturnType<typeof loadSdk>>;
type DetectionResults = Awaited<ReturnType<Sdk['detect']>>;

export function DetectionLab() {
  const id = useId();
  const [input, setInput] = useState('');
  const [result, setResult] = useState<DetectionResults | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  const example = [
    'await DecodeBox.ready;',
    `const candidates = await DecodeBox.detect(${exampleInput(input)});`,
    'console.log(candidates);',
  ].join('\n');
  const raw = result === null ? '' : JSON.stringify(result, null, 2);

  async function detect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !input) return;
    setPending(true);
    setResult(null);
    setError('');

    try {
      const sdk = await loadSdk();
      setResult(await sdk.detect(input));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  }

  function updateInput(value: string) {
    setInput(value);
    setResult(null);
    setError('');
  }

  return (
    <div className="sdk-tool">
      <div className="sdk-grid">
        <form className="sdk-panel" onSubmit={(event) => void detect(event)}>
          <label htmlFor={`${id}-input`}>Input</label>
          <textarea
            id={`${id}-input`}
            name="input"
            value={input}
            onChange={(event) => updateInput(event.target.value)}
            placeholder="Paste encoded or unfamiliar text"
            disabled={pending}
            rows={8}
          />
          <div className="sdk-actions">
            <button className="sdk-primary" type="submit" disabled={pending || input.length === 0}>
              Detect
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => updateInput('SGVsbG8sIHdvcmxkIQ==')}
            >
              Load sample
            </button>
            <CopyButton text={input} label="Copy input" />
          </div>
        </form>

        <section className="sdk-panel" aria-labelledby={`${id}-results`}>
          <h2 id={`${id}-results`}>Detection results</h2>
          <div role="status">
            {pending && <p>Detecting formats…</p>}
            {!pending && result === null && !error && <p>Run detection to see candidates.</p>}
            {result?.length === 0 && <p>No formats detected.</p>}
            {result && result.length > 0 && (
              <p>{result.length} {result.length === 1 ? 'candidate' : 'candidates'} found.</p>
            )}
          </div>
          {error && <p className="sdk-error" role="alert">{error}</p>}
          {result && result.length > 0 && (
            <ul>
              {result.map((candidate) => (
                <li key={candidate.id}>
                  <details>
                    <summary>
                      {candidate.format} · {new Intl.NumberFormat(undefined, {
                        style: 'percent',
                        maximumFractionDigits: 1,
                      }).format(candidate.confidence)} confidence
                    </summary>
                    {candidate.preview && <pre className="sdk-code">{candidate.preview}</pre>}
                    {candidate.evidence.length > 0 && (
                      <ul>
                        {candidate.evidence.map((item, index) => (
                          <li key={index}><strong>{item.label}</strong> {item.detail}</li>
                        ))}
                      </ul>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
          {result && (
            <>
              <div className="sdk-actions">
                <CopyButton text={raw} label="Copy results" />
              </div>
              <details>
                <summary>Raw SDK result</summary>
                <pre className="sdk-code">{raw}</pre>
              </details>
            </>
          )}
        </section>
      </div>

      <section className="sdk-panel" aria-labelledby={`${id}-example`}>
        <h2 id={`${id}-example`}>JavaScript example</h2>
        <pre className="sdk-code">{example}</pre>
        <div className="sdk-actions">
          <CopyButton text={example} label="Copy JavaScript" />
        </div>
      </section>
    </div>
  );
}
