// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../src/engine';
import { OPERATIONS } from '../../src/engine/operations';
import { useStore } from '../../src/store/useStore';

vi.mock('../../src/engine', async (original) => ({
  ...(await original<typeof import('../../src/engine')>()),
  bake: vi.fn(),
}));

function step(opId: string) {
  const definition = OPERATIONS.find((op) => op.id === opId)!;
  return { uid: opId, opId, args: definition.args.map((a) => ({ ...a })), disabled: false };
}

/** Starts a run that stays pending until the returned function resolves it. */
function startRun() {
  let resolve!: (value: engine.BakeResult) => void;
  vi.mocked(engine.bake).mockReturnValueOnce(new Promise((r) => (resolve = r)));
  useStore.setState({ operations: OPERATIONS, autoBake: false, steps: [step('to-hex')] });
  const run = useStore.getState().runRecipe();
  return async () => {
    resolve({ output: 'old', completedOperations: ['to-hex'] } as unknown as engine.BakeResult);
    await run;
  };
}

afterEach(() => useStore.setState({ steps: [], bakeResult: null, autoBake: true }));

describe('a run that outlives its recipe', () => {
  it.each([
    ['an empty recipe', [], false],
    ['a different recipe', [step('from-hex')], true],
  ])('cannot update the state after applying %s', async (_, next, stale) => {
    useStore.setState({ bakeResult: null });
    const finish = startRun();
    useStore.getState().setSteps(next);
    await finish();

    expect(useStore.getState()).toMatchObject({
      bakeResult: null,
      baking: false,
      pausedAt: null,
      stale,
    });
  });

  it('cannot update the state after Clear', async () => {
    const finish = startRun();
    useStore.getState().clearRecipe();
    await finish();
    expect(useStore.getState().bakeResult).toBeNull();
  });
});
