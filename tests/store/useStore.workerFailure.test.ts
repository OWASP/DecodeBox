// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../src/engine';
import { useStore } from '../../src/store/useStore';

const initial = useStore.getState();

afterEach(() => {
  useStore.setState(initial, true);
  vi.restoreAllMocks();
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

  it('clears analysing when inspect rejects', async () => {
    vi.spyOn(engine, 'inspect').mockRejectedValue(new Error('The engine worker stopped.'));

    useStore.setState({ input: 'SGVsbG8=' });
    await useStore.getState().analyse();

    expect(useStore.getState().analysing).toBe(false);
  });

  it('clears ctfRunning when hints rejects', async () => {
    vi.spyOn(engine, 'hints').mockRejectedValue(new Error('The engine worker stopped.'));

    useStore.setState({ input: 'SGVsbG8=' });
    await useStore.getState().runCtf();

    expect(useStore.getState().ctfRunning).toBe(false);
  });
});
