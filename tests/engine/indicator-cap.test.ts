import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/engine/analysis';
import {
  extractIndicators,
  hasUnlisted,
  omittedTracker,
} from '../../src/engine/analysis/indicators';

const urls = (count: number) =>
  Array.from({ length: count }, (_, i) => `http://host${i}.example/x`);

async function run(lines: string[]) {
  const analysis = await analyse(lines.join('\n'));
  return {
    urls: analysis.indicators.filter((i) => i.kind === 'url').map((i) => i.value),
    truncated: analysis.truncated,
  };
}

describe('per-kind indicator cap', () => {
  it('lists exactly 40 distinct URLs without truncation', async () => {
    const result = await run(urls(40));
    expect(result.urls).toHaveLength(40);
    expect(result.truncated).toBe(false);
  });

  it('flags the 41st distinct URL', async () => {
    const result = await run(urls(41));
    expect(result.urls).toHaveLength(40);
    expect(result.truncated).toBe(true);
  });

  it('does not flag duplicates, including case variants', async () => {
    const all = urls(40);
    const result = await run([...all, ...all, ...all.map((url) => url.toUpperCase())]);
    expect(result.urls).toHaveLength(40);
    expect(result.truncated).toBe(false);
  });

  it('keeps a distinct URL that follows repeated values', async () => {
    const repeated = Array<string>(50).fill('http://same.example/x');
    const result = await run([...repeated, 'http://later.example/x']);
    expect(result.urls).toContain('http://later.example/x');
    expect(result.urls).toHaveLength(2);
    expect(result.truncated).toBe(false);
  });


  it('does not flag a value dropped in one layer but listed from another', async () => {
    const all = urls(41);
    const last = 'http://host40.example/x';
    // The encoded copy of the 41st URL puts it in a decoded layer too.
    const result = await run([...all, btoa(last)]);
    expect(result.urls).toContain(last);
    expect(result.urls).toHaveLength(41);
    expect(result.truncated).toBe(false);
  });

  it('bounds overflow tracking for high-cardinality input', async () => {
    const input = urls(5000);
    const omitted = omittedTracker(1);
    const listed = extractIndicators(input.join('\n'), 0, '', omitted);
    expect(omitted.keys.get('url')?.size).toBe(41);
    expect(hasUnlisted(omitted, listed)).toBe(true);

    const result = await run(input);
    expect(result.urls).toHaveLength(40);
    expect(result.truncated).toBe(true);
  });
});
