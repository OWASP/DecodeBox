// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../src/engine';
import type { Inspection } from '../../src/engine/inspect';
import type { HashIdentification, Layer } from '../../src/engine/types';
import { useStore } from '../../src/store/useStore';

vi.mock('../../src/engine', async (original) => ({
  ...(await original<typeof import('../../src/engine')>()),
  inspect: vi.fn(),
  identify: vi.fn(),
}));

function makeInspection(output: string): Inspection {
  const root: Layer = {
    id: `layer-${output}`,
    depth: 0,
    format: 'Plain text',
    confidence: 1,
    byteLength: output.length,
    output,
    evidence: [],
    steps: [],
    children: [],
  };
  return {
    root,
    analysis: {
      root: {
        id: root.id,
        format: 'Plain text',
        confidence: 1,
        depth: 0,
        path: '',
        byteLength: output.length,
        output,
        preview: output,
        steps: [],
        children: [],
      },
      nodes: 1,
      maxDepth: 0,
      indicators: [],
      findings: [],
      durationMs: 1,
      truncated: false,
    },
  };
}

function holdInspect() {
  let resolve!: (value: Inspection) => void;
  vi.mocked(engine.inspect).mockReturnValueOnce(new Promise((r) => (resolve = r)));
  return (output: string) => resolve(makeInspection(output));
}

function holdIdentify() {
  let resolve!: (value: HashIdentification | null) => void;
  vi.mocked(engine.identify).mockReturnValueOnce(new Promise((r) => (resolve = r)));
  return (value: HashIdentification | null) => resolve(value);
}

beforeEach(() => {
  vi.mocked(engine.inspect).mockReset();
  vi.mocked(engine.identify).mockReset();
  useStore.setState({
    input: 'old-input',
    inputEncoding: 'Raw bytes',
    root: null,
    chain: [],
    identification: null,
    analysis: null,
    activeLayerId: null,
    analysing: false,
    autoBake: false,
    steps: [],
  });
});

afterEach(() => {
  useStore.setState({
    input: '',
    root: null,
    chain: [],
    identification: null,
    analysis: null,
    activeLayerId: null,
    analysing: false,
  });
});

describe('stale analysis runs', () => {
  it('keeps only the latest input result and finishes loading when an older inspect resolves later', async () => {
    const finishOld = holdInspect();
    vi.mocked(engine.identify).mockResolvedValue(null);
    const oldRun = useStore.getState().analyse();
    expect(useStore.getState().analysing).toBe(true);

    useStore.getState().setInput('new-input');
    const finishNew = holdInspect();
    const newRun = useStore.getState().analyse();
    expect(useStore.getState().analysing).toBe(true);

    finishNew('NEW');
    await newRun;
    expect(useStore.getState().analysing).toBe(false);
    expect(useStore.getState().root?.output).toBe('NEW');

    finishOld('OLD');
    await oldRun;
    expect(useStore.getState().analysing).toBe(false);
    expect(useStore.getState().root?.output).toBe('NEW');
  });

  it('drops an older run that is still awaiting identify when the input changes', async () => {
    vi.mocked(engine.inspect).mockResolvedValueOnce(makeInspection('OLD'));
    const finishOldIdentify = holdIdentify();
    const oldRun = useStore.getState().analyse();
    await vi.waitFor(() => expect(engine.identify).toHaveBeenCalledTimes(1));

    useStore.getState().setInput('new-input');
    vi.mocked(engine.inspect).mockResolvedValueOnce(makeInspection('NEW'));
    vi.mocked(engine.identify).mockResolvedValueOnce(null);
    const newRun = useStore.getState().analyse();
    await newRun;

    expect(useStore.getState().root?.output).toBe('NEW');
    expect(useStore.getState().analysing).toBe(false);

    finishOldIdentify({
      matches: [],
      summary: 'MD5',
      oneWay: true,
    });
    await oldRun;

    expect(useStore.getState().root?.output).toBe('NEW');
    expect(useStore.getState().identification).toBeNull();
    expect(useStore.getState().analysing).toBe(false);
  });

  it('keeps analysing true and drops old identification when old identify resolves while new inspect is still pending', async () => {
    vi.mocked(engine.inspect).mockResolvedValueOnce(makeInspection('OLD'));
    const finishOldIdentify = holdIdentify();
    const oldRun = useStore.getState().analyse();
    await vi.waitFor(() => expect(engine.identify).toHaveBeenCalledTimes(1));

    useStore.getState().setInput('new-input');
    const finishNewInspect = holdInspect();
    vi.mocked(engine.identify).mockResolvedValueOnce(null);
    const newRun = useStore.getState().analyse();
    expect(useStore.getState().analysing).toBe(true);

    finishOldIdentify({
      matches: [],
      summary: 'MD5',
      oneWay: true,
    });
    await oldRun;

    expect(useStore.getState().root).toBeNull();
    expect(useStore.getState().identification).toBeNull();
    expect(useStore.getState().analysing).toBe(true);

    finishNewInspect('NEW');
    await newRun;

    expect(useStore.getState().root?.output).toBe('NEW');
    expect(useStore.getState().identification).toBeNull();
    expect(useStore.getState().analysing).toBe(false);
  });

  it('does not apply a stale result after the input is cleared', async () => {
    const finishOld = holdInspect();
    vi.mocked(engine.identify).mockResolvedValue(null);
    const oldRun = useStore.getState().analyse();

    useStore.getState().clearInput();
    expect(useStore.getState().analysing).toBe(false);

    finishOld('OLD');
    await oldRun;

    expect(useStore.getState().root).toBeNull();
    expect(useStore.getState().chain).toEqual([]);
    expect(useStore.getState().analysing).toBe(false);
  });
});
