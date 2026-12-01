import { useState } from 'react';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult('Copied');
    } catch {
      setResult('Copy failed');
    }
  }

  return (
    <span className="sdk-copy">
      <button type="button" onClick={() => void copy()}>{label}</button>
      <span role="status">{result}</span>
    </span>
  );
}
