// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../src/engine';
import { CtfView } from '../../src/components/ctf/CtfView';
import { DetectionStrip } from '../../src/components/panes/DetectionStrip';
import { useStore } from '../../src/store/useStore';

const initial = useStore.getState();

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  useStore.setState(initial, true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useStore busy-state recovery on engine/worker rejection', () => {
  it('clears baking and surfaces the error when runRecipe or stepOnce rejects', async () => {
    vi.spyOn(engine, 'bake').mockRejectedValue(new Error('The engine worker stopped.'));

    useStore.setState({
      input: 'SGVsbG8=',
      steps: [{ uid: 's1', opId: 'from-base64', args: [], disabled: false }],
    });

    await useStore.getState().runRecipe();
    expect(useStore.getState().baking).toBe(false);
    expect(useStore.getState().bakeResult?.error?.message).toBe('The engine worker stopped.');

    useStore.setState({ pausedAt: 0, bakeResult: null });
    await useStore.getState().stepOnce();
    expect(useStore.getState().baking).toBe(false);
    expect(useStore.getState().bakeResult?.error?.message).toBe('The engine worker stopped.');
  });

  it('clears prior analysis results and surfaces the error when inspect rejects on a new input', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const layerA: engine.Layer = {
      id: 'root-a',
      depth: 0,
      format: 'Base64',
      confidence: 0.9,
      byteLength: 8,
      output: 'Hello',
      evidence: [],
      steps: [],
      children: [],
    };
    const reportA: engine.Analysis = {
      root: { ...layerA, path: 'input', preview: 'Hello', children: [] },
      nodes: 1,
      maxDepth: 0,
      durationMs: 1,
      findings: [],
      indicators: [],
      truncated: false,
    };

    const inspectSpy = vi
      .spyOn(engine, 'inspect')
      .mockResolvedValueOnce({ root: layerA, analysis: reportA })
      .mockRejectedValueOnce(new Error('The engine worker stopped.'));
    vi.spyOn(engine, 'identify').mockResolvedValue(null);

    useStore.setState({ input: 'SGVsbG8=' });
    await useStore.getState().analyse();
    expect(useStore.getState()).toMatchObject({
      root: layerA,
      analysis: reportA,
      activeLayerId: 'root-a',
      analysing: false,
      analysisError: null,
    });

    // Switch to non-empty input B where inspect rejects: A's results must be cleared and error surfaced.
    useStore.setState({ input: 'V29ybGQ=' });
    await useStore.getState().analyse();

    expect(inspectSpy).toHaveBeenCalledTimes(2);
    expect(useStore.getState()).toMatchObject({
      root: null,
      chain: [],
      activeLayerId: null,
      identification: null,
      analysis: null,
      analysing: false,
      analysisError: 'The engine worker stopped.',
    });

    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(() => root.render(createElement(DetectionStrip)));
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'The engine worker stopped.',
      );
    } finally {
      act(() => root.unmount());
    }
  });

  it('keeps stale analyse rejections from clearing a newer run', async () => {
    const stale = deferred<{ root: engine.Layer; analysis: engine.Analysis }>();
    const freshLayer: engine.Layer = {
      id: 'root-b',
      depth: 0,
      format: 'Hex',
      confidence: 0.9,
      byteLength: 4,
      output: 'OK',
      evidence: [],
      steps: [],
      children: [],
    };
    const freshReport: engine.Analysis = {
      root: { ...freshLayer, path: 'input', preview: 'OK', children: [] },
      nodes: 1,
      maxDepth: 0,
      durationMs: 1,
      findings: [],
      indicators: [],
      truncated: false,
    };

    vi.spyOn(engine, 'inspect')
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ root: freshLayer, analysis: freshReport });
    vi.spyOn(engine, 'identify').mockResolvedValue(null);

    useStore.setState({ input: 'AAAA' });
    const first = useStore.getState().analyse();

    useStore.setState({ input: '4f4b' });
    await useStore.getState().analyse();

    stale.reject(new Error('Stale worker crash'));
    await first;

    expect(useStore.getState()).toMatchObject({
      root: freshLayer,
      analysis: freshReport,
      activeLayerId: 'root-b',
      analysing: false,
      analysisError: null,
    });
  });

  it('clears prior CTF hints, surfaces the error, and ignores stale rejections', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const reportA: engine.CtfReport = {
      flags: [{ text: 'flag{ok}', depth: 0, path: 'input', known: true }],
      hints: [],
      truncated: false,
      layers: 1,
      durationMs: 2,
    };
    const stale = deferred<engine.CtfReport>();

    vi.spyOn(engine, 'hints')
      .mockResolvedValueOnce(reportA)
      .mockRejectedValueOnce(new Error('The engine worker stopped.'))
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(reportA);

    useStore.setState({ input: 'flag{ok}' });
    await useStore.getState().runCtf();
    expect(useStore.getState()).toMatchObject({ ctf: reportA, ctfRunning: false, ctfError: null });

    useStore.setState({ input: 'other-input' });
    await useStore.getState().runCtf();
    expect(useStore.getState()).toMatchObject({
      ctf: null,
      ctfRunning: false,
      ctfError: 'The engine worker stopped.',
    });

    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(() => root.render(createElement(CtfView)));
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'The engine worker stopped.',
      );
    } finally {
      act(() => root.unmount());
    }

    // Stale CTF rejection must not clobber a newer successful run.
    useStore.setState({ input: 'third' });
    const third = useStore.getState().runCtf();
    useStore.setState({ input: 'flag{ok}' });
    await useStore.getState().runCtf();

    stale.reject(new Error('Stale CTF failure'));
    await third;

    expect(useStore.getState()).toMatchObject({
      ctf: reportA,
      ctfRunning: false,
      ctfError: null,
    });
  });

  it('ignores a pending CTF rejection when input is cleared without starting a second scan', async () => {
    const pending = deferred<engine.CtfReport>();
    vi.spyOn(engine, 'hints').mockReturnValueOnce(pending.promise);

    useStore.setState({ input: 'flag{pending}' });
    const run = useStore.getState().runCtf();
    expect(useStore.getState().ctfRunning).toBe(true);

    useStore.getState().clearInput();
    expect(useStore.getState()).toMatchObject({
      input: '',
      ctf: null,
      ctfRunning: false,
      ctfError: null,
    });

    pending.reject(new Error('The engine worker stopped.'));
    await run;

    expect(useStore.getState()).toMatchObject({
      input: '',
      ctf: null,
      ctfRunning: false,
      ctfError: null,
    });
  });
});
