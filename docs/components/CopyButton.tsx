import { useState } from 'react';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<{ text: string; message: string }>();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ text, message: 'Copied' });
    } catch {
      setResult({ text, message: 'Copy failed' });
    }
  }

  return (
    <span className="sdk-copy">
      <button type="button" onClick={() => void copy()}>{label}</button>
      <span role="status">{result?.text === text ? result.message : ''}</span>
    </span>
  );
}
