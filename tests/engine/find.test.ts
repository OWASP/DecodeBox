import { describe, expect, it } from 'vitest';
import {
  analyse,
  findInLayers,
  findInLayersWithStatus,
  isValidQuery,
} from '../../src/engine/index';


function wrap(value: string, times: number): string {
  let out = value;
  for (let i = 0; i < times; i++) out = Buffer.from(out).toString('base64');
  return out;
}

describe('finding a string across every layer', () => {
  const BURIED = wrap('{"user":"ada","role":"admin"}', 3);

  it('finds a word that only exists after three decodes', async () => {
    const { root } = await analyse(BURIED);

    expect(BURIED).not.toContain('admin');

    const hits = findInLayers(root, 'admin');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.depth).toBeGreaterThan(0);
    expect(hits[0]?.path).toContain('Base64');
  });

  it('says where it found it, and what was around it', async () => {
    const { root } = await analyse(BURIED);
    const [hit] = findInLayers(root, 'admin');

    expect(hit?.match).toBe('admin');
    expect(hit?.offset).toBeGreaterThan(0);
    expect(`${hit?.before}${hit?.match}${hit?.after}`).toContain('"role":"admin"');
    expect(hit?.steps.length).toBeGreaterThan(0);
  });

  it('finds text beyond ASCII, and shows it as text', async () => {
    const { root } = await analyse(wrap('{"msg":"درود بر تو"}', 2));
    const [hit] = findInLayers(root, 'درود');

    expect(hit?.match).toBe('درود');
    expect(hit?.after).toContain('بر تو');
  });

  it('is case insensitive unless told otherwise', async () => {
    const { root } = await analyse(BURIED);

    expect(findInLayers(root, 'ADMIN')).not.toHaveLength(0);
    expect(findInLayers(root, 'ADMIN', { caseSensitive: true })).toHaveLength(0);
  });

  it('reads a pattern as a pattern only when asked', async () => {
    const { root } = await analyse(wrap('id=4021 id=7788', 2));

    expect(findInLayers(root, 'id=[0-9]+')).toHaveLength(0);

    const matches = findInLayers(root, 'id=[0-9]+', { regex: true });
    expect(matches.map((m) => m.match)).toEqual(['id=4021', 'id=7788']);
  });

  it('reports the shallowest sighting first', async () => {
    const { root } = await analyse(`flag ${wrap('the flag is here', 3)}`);
    const depths = findInLayers(root, 'flag').map((m) => m.depth);

    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    expect(depths[0]).toBe(0);
  });

  it('treats a broken pattern as no results rather than as a crash', async () => {
    const { root } = await analyse(BURIED);

    expect(() => findInLayers(root, '(unclosed', { regex: true })).not.toThrow();
    expect(findInLayers(root, '(unclosed', { regex: true })).toEqual([]);
    expect(isValidQuery('(unclosed', true)).toBe(false);
    expect(isValidQuery('(unclosed', false)).toBe(true);
  });

  it('does not spin forever on a pattern that matches nothing at all', async () => {
    const { root } = await analyse(BURIED);
    const matches = findInLayers(root, 'x*', { regex: true, maxPerLayer: 5 });
    expect(matches.length).toBeLessThanOrEqual(5 * 40);
  });

  it('stays inside the caps it advertises', async () => {
    const { root } = await analyse(wrap('a'.repeat(4000), 2));
    const matches = findInLayers(root, 'a', { maxPerLayer: 3, maxTotal: 7 });

    expect(matches.length).toBeLessThanOrEqual(7);
  });

  it('finds a match ending at the exact scan limit without reporting truncation', async () => {
    const { root } = await analyse('small input');
    root.output = 'x'.repeat(512 * 1024 - 'needle'.length) + 'needle';

    const result = findInLayersWithStatus(root, 'needle');

    expect(root.output).toHaveLength(524288);
    expect(result.matches.map((match) => [match.match, match.offset])).toEqual([['needle', 524282]]);
    expect(result.truncated).toBe(false);
  });

  it('reports truncation when a match crosses the scan cutoff', async () => {
    const { root } = await analyse('small input');
    root.output = 'x'.repeat(524283) + 'needle';

    const result = findInLayersWithStatus(root, 'needle');

    expect(result.matches).toEqual([]);
    expect(result.truncated).toBe(true);
  });

  it('reports truncation when a match starts beyond the scan cutoff', async () => {
    const { root } = await analyse('small input');
    root.output = 'x'.repeat(524288) + 'needle';

    const result = findInLayersWithStatus(root, 'needle');

    expect(result.matches).toEqual([]);
    expect(result.truncated).toBe(true);
  });

  it('returns matches from searched layers and reports truncation from another layer', async () => {
    const { root } = await analyse('needle');
    root.children.push({
      ...root,
      id: 'oversized-layer',
      depth: 1,
      output: 'x'.repeat(524289),
      children: [],
    });

    const result = findInLayersWithStatus(root, 'needle');

    expect(result.matches.map((match) => match.match)).toEqual(['needle']);
    expect(result.truncated).toBe(true);
  });

  it('keeps findInLayers returning a plain array', async () => {
    const { root } = await analyse('needle');

    expect(Array.isArray(findInLayers(root, 'needle'))).toBe(true);
  });

  it('finds nothing in nothing, without complaint', async () => {
    const { root } = await analyse('some ordinary text');
    expect(findInLayers(root, '')).toEqual([]);
    expect(findInLayers(root, 'absent')).toEqual([]);
  });
});
