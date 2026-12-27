// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JsonView, MAX_HIGHLIGHT_CHARS, MAX_HIGHLIGHT_TOKENS } from '../../../src/components/result/JsonView';

let container: HTMLDivElement;
let root: Root;

function renderJson(source: string) {
  act(() => {
    root.render(
      <pre>
        <JsonView source={source} />
      </pre>,
    );
  });
  const pre = container.querySelector('pre')!;
  return {
    text: pre.textContent ?? '',
    spans: pre.querySelectorAll('span'),
  };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('JsonView', () => {
  it('highlights JSON at or below MAX_HIGHLIGHT_CHARS without wrapping whitespace in spans', () => {
    const prefix = '{\n  "k": "';
    const suffix = '"\n}';
    const atLimit = `${prefix}${'a'.repeat(MAX_HIGHLIGHT_CHARS - prefix.length - suffix.length)}${suffix}`;
    expect(atLimit.length).toBe(MAX_HIGHLIGHT_CHARS);

    const { text, spans } = renderJson(atLimit);
    expect(text).toBe(atLimit);
    // Only {, "k", :, "...", } should be wrapped in spans (no spans for whitespace).
    expect(spans.length).toBe(5);
    expect(Array.from(spans).some((span) => /^\s+$/.test(span.textContent ?? ''))).toBe(false);
  });

  it('falls back to plain text above MAX_HIGHLIGHT_CHARS while preserving full text', () => {
    const prefix = '{"k":"';
    const suffix = '"}';
    const overLimit = `${prefix}${'b'.repeat(MAX_HIGHLIGHT_CHARS - prefix.length - suffix.length + 1)}${suffix}`;
    expect(overLimit.length).toBe(MAX_HIGHLIGHT_CHARS + 1);

    const { text, spans } = renderJson(overLimit);
    expect(spans.length).toBe(0);
    expect(text).toBe(overLimit);
  });

  it('bounds token creation for dense JSON below MAX_HIGHLIGHT_CHARS and preserves full text', () => {
    // Each `1,` produces 2 span tokens (`1` and `,`), so 4000+ items exceed MAX_HIGHLIGHT_TOKENS
    // while staying well below MAX_HIGHLIGHT_CHARS.
    const itemCount = Math.ceil(MAX_HIGHLIGHT_TOKENS / 2) + 50;
    const dense = `[${Array.from({ length: itemCount }, () => '1').join(',')}]`;
    expect(dense.length).toBeLessThan(MAX_HIGHLIGHT_CHARS);

    const { text, spans } = renderJson(dense);
    expect(spans.length).toBe(0);
    expect(text).toBe(dense);
  });

  it('keeps rendered span count bounded compared to unguarded tokenization', () => {
    const prettySample = JSON.stringify(
      Array.from({ length: 1200 }, (_, i) => ({ id: i, ok: true })),
      null,
      2,
    );
    expect(prettySample.length).toBeLessThan(MAX_HIGHLIGHT_CHARS);

    const { text, spans } = renderJson(prettySample);
    expect(text).toBe(prettySample);
    expect(spans.length).toBeLessThanOrEqual(MAX_HIGHLIGHT_TOKENS);
    // Previously this 1200-entry array created >12,000 spans (including whitespace).
    expect(spans.length).toBe(0);
  });
});
