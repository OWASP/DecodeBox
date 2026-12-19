// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../engine';
import { OPERATIONS } from '../engine/operations';
import { watchInput } from '../hooks/useAnalysis';
import { useStore } from './useStore';

vi.mock('../engine', async (original) => ({
  ...(await original<typeof import('../engine')>()),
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

afterEach(() => vi.useRealTimers());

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
    const stop = watchInput();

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
    stop();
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
