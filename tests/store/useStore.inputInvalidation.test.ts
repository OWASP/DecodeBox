// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../src/engine';
import { OPERATIONS } from '../../src/engine/operations';
import { watchInput } from '../../src/hooks/useAnalysis';
import { useStore } from '../../src/store/useStore';

vi.mock('../../src/engine', async (original) => ({
  ...(await original<typeof import('../../src/engine')>()),
  bake: vi.fn(),
}));

const definition = OPERATIONS.find((o) => o.id === 'to-hex')!;
const step = (uid: string) => ({
  uid,
  opId: 'to-hex',
  args: definition.args.map((arg) => ({ ...arg })),
  disabled: false,
});

const answer = (output: string) =>
  ({ output, completedOperations: ['to-hex'] }) as unknown as engine.BakeResult;

/** A run that stays in flight until `finish` is called. */
function holdNextRun() {
  let finish!: (result: engine.BakeResult) => void;
  vi.mocked(engine.bake).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  return (output: string) => finish(answer(output));
}


const start = {
  operations: OPERATIONS,
  autoBake: false,
  steps: [step('a'), step('b')],
  input: 'hello',
  inputEncoding: 'UTF-8',
  bakeResult: null,
  baking: false,
  stale: false,
  pausedAt: null,
  breakpoints: [],
  recent: [],
  analyse: vi.fn(async () => undefined),
};

beforeEach(() => {
  vi.mocked(engine.bake).mockReset();
  useStore.setState(start as never);
});

const watchers: Array<() => void> = [];

/** Starts the auto-run watcher and makes sure it is stopped, even if the test fails. */
function watch() {
  const stop = watchInput();
  watchers.push(stop);
  return stop;
}

afterEach(() => {
  watchers.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
});

describe('a run in flight when the input changes', () => {
  it('does not bring back output after the input is cleared', async () => {
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    useStore.getState().clearInput();
    finish('OLD');
    await run;

    expect(useStore.getState()).toMatchObject({ bakeResult: null, baking: false, stale: false });
    expect(useStore.getState().recent).toEqual([]);
  });

  it('does not mark old output as current after the input changes (auto-run off)', async () => {
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    useStore.getState().setInput('changed');
    finish('OLD');
    await run;

    expect(useStore.getState()).toMatchObject({ bakeResult: null, baking: false, stale: true });
    expect(useStore.getState().recent).toEqual([]);
  });

  it('is dropped when only the encoding changes', async () => {
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    useStore.getState().setInputEncoding('Raw bytes');
    finish('OLD');
    await run;

    expect(useStore.getState()).toMatchObject({ bakeResult: null, baking: false, stale: true });
  });

  it('clears the pause along with the output when the input is cleared', () => {
    useStore.setState({ pausedAt: 1, bakeResult: answer('partial') } as never);
    useStore.getState().clearInput();
    expect(useStore.getState()).toMatchObject({ pausedAt: null, bakeResult: null });
  });

  it('clears the pause when the input is emptied by typing', () => {
    useStore.setState({ pausedAt: 1, bakeResult: answer('partial') } as never);
    useStore.getState().setInput('');
    expect(useStore.getState()).toMatchObject({ pausedAt: null, bakeResult: null });
  });
});

describe('a step in flight when the input changes', () => {
  it('leaves the result and the pause as they were', async () => {
    useStore.setState({ pausedAt: 0, bakeResult: answer('first') } as never);
    const finish = holdNextRun();
    const stepping = useStore.getState().stepOnce();
    useStore.getState().setInput('changed');
    finish('second');
    await stepping;

    const state = useStore.getState();
    expect(state.bakeResult).toMatchObject({ output: 'first' });
    expect(state.pausedAt).toBe(0);
    expect(state.baking).toBe(false);
    expect(state.stale).toBe(true);
  });
});

describe('overlapping runs', () => {
  it('lets the newer run win when the older one finishes last', async () => {
    const finishOld = holdNextRun();
    const old = useStore.getState().runRecipe();
    const finishNew = holdNextRun();
    const fresh = useStore.getState().runRecipe();

    finishNew('NEW');
    await fresh;
    finishOld('OLD');
    await old;

    expect(useStore.getState().bakeResult).toMatchObject({ output: 'NEW' });
    expect(useStore.getState().baking).toBe(false);
  });

  it('keeps baking on until the newer run is done when the older one finishes first', async () => {
    const finishOld = holdNextRun();
    const old = useStore.getState().runRecipe();
    const finishNew = holdNextRun();
    const fresh = useStore.getState().runRecipe();

    finishOld('OLD');
    await old;
    expect(useStore.getState().bakeResult).toBeNull();
    expect(useStore.getState().baking).toBe(true);

    finishNew('NEW');
    await fresh;
    expect(useStore.getState().bakeResult).toMatchObject({ output: 'NEW' });
    expect(useStore.getState().baking).toBe(false);
  });

  it('drops the old run and keeps the new one when the input changes between them', async () => {
    const finishOld = holdNextRun();
    const old = useStore.getState().runRecipe();
    useStore.getState().setInput('changed');
    const finishNew = holdNextRun();
    const fresh = useStore.getState().runRecipe();

    finishOld('OLD');
    await old;
    expect(useStore.getState().baking).toBe(true);

    finishNew('NEW');
    await fresh;
    expect(useStore.getState()).toMatchObject({
      bakeResult: { output: 'NEW' },
      baking: false,
      stale: false,
    });
  });
});

describe('the auto-run delay', () => {
  it('does not let a run finish inside the delay and put its output back', async () => {
    vi.useFakeTimers();
    useStore.setState({ autoBake: true } as never);
    watch();

    const finishOld = holdNextRun();
    const old = useStore.getState().runRecipe();

    useStore.getState().setInput('hello!');
    finishOld('OLD');
    await old;
    expect(useStore.getState().bakeResult).toBeNull();
    expect(useStore.getState().baking).toBe(false);

    const finishNew = holdNextRun();
    await vi.advanceTimersByTimeAsync(300);
    expect(useStore.getState().baking).toBe(true);
    finishNew('NEW');
    await vi.advanceTimersByTimeAsync(0);

    expect(useStore.getState()).toMatchObject({ bakeResult: { output: 'NEW' }, baking: false });
  });
});

describe('a run that should be left alone', () => {
  it('lands when the input is set to what it already was', async () => {
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    useStore.getState().setInput('hello');
    useStore.getState().setInput('hello', 'UTF-8');
    finish('OK');
    await run;

    expect(useStore.getState()).toMatchObject({
      bakeResult: { output: 'OK' },
      baking: false,
      stale: false,
    });
  });

  it('lands when something unrelated to the input changes', async () => {
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    useStore.getState().toggleBreakpoint('a');
    useStore.getState().selectStep('b');
    finish('OK');
    await run;

    expect(useStore.getState().bakeResult).toMatchObject({ output: 'OK' });
  });
});

describe('Auto-run switched off while an automatic run is waiting', () => {
  const previous = () => useStore.setState({ bakeResult: answer('PREVIOUS'), autoBake: true } as never);

  it('marks the output on screen stale', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    useStore.getState().setInput('hello!');
    useStore.getState().setAutoBake(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(engine.bake).not.toHaveBeenCalled();
    expect(useStore.getState()).toMatchObject({
      bakeResult: { output: 'PREVIOUS' },
      stale: true,
      baking: false,
    });
  });

  it('also does when the input changed while a run was in flight', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    useStore.getState().setInput('hello!');
    useStore.getState().setAutoBake(false);
    finish('OLD');
    await run;
    await vi.advanceTimersByTimeAsync(500);

    expect(engine.bake).toHaveBeenCalledTimes(1);
    expect(useStore.getState()).toMatchObject({
      bakeResult: { output: 'PREVIOUS' },
      stale: true,
      baking: false,
    });
  });

  it('leaves the output alone when no run was waiting', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    useStore.getState().setAutoBake(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(useStore.getState()).toMatchObject({ bakeResult: { output: 'PREVIOUS' }, stale: false });
  });

  it('leaves a run alone that has already started', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    const finish = holdNextRun();
    useStore.getState().setInput('hello!');
    await vi.advanceTimersByTimeAsync(300);
    expect(engine.bake).toHaveBeenCalledTimes(1);

    useStore.getState().setAutoBake(false);
    finish('NEW');
    await vi.advanceTimersByTimeAsync(0);

    expect(useStore.getState()).toMatchObject({
      bakeResult: { output: 'NEW' },
      stale: false,
      baking: false,
    });
  });

  it('does not mark an emptied input stale', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    useStore.getState().setInput('hello!');
    useStore.getState().clearInput();
    useStore.getState().setAutoBake(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(useStore.getState()).toMatchObject({ bakeResult: null, stale: false });
  });

  it('keeps a current result when Auto-run is toggled without editing the input', async () => {
    vi.useFakeTimers();
    watch();

    const finish = holdNextRun();
    useStore.getState().setAutoBake(true);
    finish('CURRENT');
    await vi.advanceTimersByTimeAsync(150);
    useStore.getState().setAutoBake(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(engine.bake).toHaveBeenCalledTimes(1);
    expect(useStore.getState()).toMatchObject({ bakeResult: { output: 'CURRENT' }, stale: false });
  });

  it('keeps a manual result produced during the delay current', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    useStore.getState().setInput('hello!');
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    finish('NEW');
    await run;
    await vi.advanceTimersByTimeAsync(219);
    useStore.getState().setAutoBake(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(engine.bake).toHaveBeenCalledTimes(1);
    expect(useStore.getState()).toMatchObject({ bakeResult: { output: 'NEW' }, stale: false });
  });

  it('marks a manual result stale if the input changes again before cancellation', async () => {
    vi.useFakeTimers();
    previous();
    watch();

    useStore.getState().setInput('hello!');
    const finish = holdNextRun();
    const run = useStore.getState().runRecipe();
    finish('NEW');
    await run;
    useStore.getState().setInput('hello!!');
    useStore.getState().setAutoBake(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(engine.bake).toHaveBeenCalledTimes(1);
    expect(useStore.getState()).toMatchObject({ bakeResult: { output: 'NEW' }, stale: true });
  });
});

describe('Re-wrap', () => {
  beforeEach(async () => {
    const actual = await vi.importActual<typeof engine>('../../src/engine');
    vi.mocked(engine.bake).mockImplementation(actual.bake);
    useStore.setState({ steps: [], rewrapBlockers: null });
  });

  it.each(['stale', 'pending', 'paused'])('preserves a %s preview until completion', async (reason) => {
    const { addStep, setInput, runRecipe, rewrapRecipe } = useStore.getState();
    addStep('from-base64');
    setInput('NDg2OQ==', 'UTF-8', 'sample.txt');
    const pending = reason === 'pending';
    const paused = reason === 'paused';
    if (pending) {
      useStore.getState().setAutoBake(true);
      await vi.waitFor(() => expect(useStore.getState().baking).toBe(false));
    } else {
      await runRecipe();
    }
    expect(useStore.getState().bakeResult?.output).toBe('4869');
    addStep('to-hex');
    if (paused) {
      useStore.getState().toggleBreakpoint(useStore.getState().steps[1]!.uid);
      await runRecipe();
    }
    const before = useStore.getState();
    expect(before).toMatchObject({
      stale: reason === 'stale', baking: pending, pausedAt: paused ? 1 : null, bakeResult: { output: '4869' },
    });

    rewrapRecipe();
    expect(useStore.getState().input).toBe('NDg2OQ==');
    rewrapRecipe();
    const blocked = useStore.getState();
    expect(blocked.input).toBe('NDg2OQ==');
    expect(blocked.steps).toBe(before.steps);
    expect(blocked.bakeResult).toBe(before.bakeResult);
    expect(blocked).toEqual({ ...before, rewrapBlockers: reason });
    expect(engine.bake).toHaveBeenCalledTimes(reason === 'stale' ? 1 : 2);

    if (pending) {
      await vi.waitFor(() => expect(useStore.getState().baking).toBe(false));
      useStore.getState().setAutoBake(false);
    } else if (paused) {
      await before.stepOnce();
    } else {
      await runRecipe();
    }
    expect(engine.bake).toHaveBeenCalledTimes(paused ? 3 : 2);
    expect(useStore.getState()).toMatchObject({
      bakeResult: { output: '34 38 36 39' }, stale: false, pausedAt: null, rewrapBlockers: null,
    });
    rewrapRecipe();
    expect(useStore.getState().input).toBe('34 38 36 39');
    expect(useStore.getState().steps.map((s) => s.opId)).toEqual(['from-hex', 'to-base64']);
    await runRecipe();
    expect(useStore.getState().bakeResult?.output).toBe('NDg2OQ==');
  });

  async function hexPreview(input: string) {
    vi.useFakeTimers();
    const s = useStore.getState();
    s.addStep('to-hex');
    s.setInput(input);
    s.setAutoBake(true);
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(engine.bake).mockClear();
    return watch();
  }

  it.each(['automatic', 'manual'])('protects an edit until the %s run finishes', async (mode) => {
    await hexPreview('A');
    const { setInput, runRecipe, rewrapRecipe } = useStore.getState();
    expect(useStore.getState().bakeResult?.output).toBe('41');
    setInput('B');
    const before = useStore.getState();
    if (mode === 'manual') await runRecipe();
    await vi.advanceTimersByTimeAsync(219);
    if (mode === 'automatic') {
      for (let i = 0; i < 2; i++) {
        rewrapRecipe();
        const blocked = useStore.getState();
        expect(blocked.input).toBe('B');
        expect(blocked.steps).toBe(before.steps);
        expect(blocked.bakeResult).toBe(before.bakeResult);
        expect(blocked.rewrapBlockers).toBe('pending');
      }
      expect(engine.bake).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(engine.bake).toHaveBeenCalledTimes(1);
    expect(useStore.getState()).toMatchObject({ bakeResult: { output: '42' }, rewrapBlockers: null });

    rewrapRecipe();
    expect(useStore.getState()).toMatchObject({ input: '42', steps: [{ opId: 'from-hex' }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(useStore.getState().bakeResult?.output).toBe('B');
  });

  it.each(['encoding only', 'watcher stopped'])('asks for Run when no bake is scheduled (%s)', async (change) => {
    const stop = await hexPreview('é');
    const { setInput, runRecipe, rewrapRecipe } = useStore.getState();
    expect(useStore.getState().bakeResult?.output).toBe('c3 a9');
    if (change === 'encoding only') {
      setInput('é', 'Raw bytes', 'sample.bin');
    } else {
      setInput('A');
      rewrapRecipe();
      stop();
      expect(useStore.getState().rewrapBlockers).toBe('stale');
      setInput('B');
      watch();
    }
    await vi.advanceTimersByTimeAsync(220);
    expect(engine.bake).not.toHaveBeenCalled();
    rewrapRecipe();
    expect(useStore.getState().rewrapBlockers).toBe('stale');
    await runRecipe();
    expect(useStore.getState().rewrapBlockers).toBeNull();
    expect(useStore.getState().bakeResult?.output).toBe(change === 'encoding only' ? 'e9' : '42');
  });

  it('uses the input while the first run has no preview', async () => {
    const { addStep, runRecipe, rewrapRecipe } = useStore.getState();
    addStep('from-base64');
    const finish = holdNextRun();
    const run = runRecipe();
    rewrapRecipe();
    finish('OLD');
    await run;
    expect(useStore.getState()).toMatchObject({
      input: 'hello', steps: [{ opId: 'to-base64' }], bakeResult: null, rewrapBlockers: null,
    });
  });

  it('inverts a never-run recipe using the current input even when marked stale', () => {
    const { addStep, setInput, rewrapRecipe } = useStore.getState();
    addStep('from-base64');
    setInput('Hi');
    expect(useStore.getState()).toMatchObject({ stale: true, bakeResult: null });

    rewrapRecipe();
    expect(useStore.getState()).toMatchObject({
      input: 'Hi', steps: [{ opId: 'to-base64' }], rewrapBlockers: null,
    });
  });

  it('guards an empty successful output after an input-only edit', async () => {
    const { addStep, setInput, runRecipe, rewrapRecipe } = useStore.getState();
    addStep('from-hex');
    setInput('');
    await runRecipe();
    setInput('41');
    rewrapRecipe();
    expect(useStore.getState()).toMatchObject({
      input: '41', stale: true, bakeResult: { output: '' }, rewrapBlockers: 'stale',
    });
  });

  it('uses the input when the last run failed', async () => {
    const { addStep, setInput, runRecipe, rewrapRecipe } = useStore.getState();
    addStep('from-hex');
    setInput('zz');
    await runRecipe();
    expect(useStore.getState().bakeResult?.error).toBeDefined();
    useStore.setState({ stale: true });

    rewrapRecipe();
    expect(useStore.getState()).toMatchObject({
      input: 'zz', steps: [{ opId: 'to-hex' }], rewrapBlockers: null,
    });
  });
});
