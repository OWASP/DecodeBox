// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../../src/store/useStore';
import { OPERATIONS } from '../../src/engine/operations';

describe('store recipe import', () => {
  beforeEach(() => {
    localStorage.clear();
    useStore.setState({ operations: OPERATIONS, savedRecipes: [], savedRecipesReady: true, steps: [] });
  });

  it('rejects unknown operation ids through the store flow', () => {
    const result = useStore.getState().importRecipes(JSON.stringify({
      version: 1,
      recipes: [{
        id: 'r1',
        name: 'unknown',
        steps: [{ uid: 'u1', opId: 'not-in-catalogue', args: [], disabled: false }],
      }],
    }));
    expect(result.imported).toBe(0);
    expect(result.skipped).toBe(1);
    expect(useStore.getState().savedRecipes).toHaveLength(0);
  });

  it('does not load a saved recipe before catalogue normalization is complete', () => {
    const runRecipe = vi.fn(async () => {});
    useStore.setState({
      operations: [],
      savedRecipesReady: false,
      savedRecipes: [{
        id: 'r1',
        name: 'unvalidated',
        savedAt: 1,
        steps: [{ uid: 'u1', opId: 'unknown-op', args: [], disabled: false }],
      }],
      steps: [],
      dialog: 'library',
      runRecipe,
    });

    useStore.getState().loadSavedRecipe('r1');

    expect(useStore.getState().steps).toEqual([]);
    expect(useStore.getState().dialog).toBe('library');
    expect(runRecipe).not.toHaveBeenCalled();
  });

  it('does not update the store when saving a recipe cannot be persisted', () => {
    useStore.setState({
      savedRecipes: [{ id: 'r1', name: 'kept', savedAt: 1, steps: [] }],
    });
    const before = useStore.getState().savedRecipes;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(useStore.getState().saveCurrentRecipe('new', [])).toBe(false);
    expect(useStore.getState().savedRecipes).toBe(before);

    spy.mockRestore();
  });

  it('does not update the store when deleting a recipe cannot be persisted', () => {
    useStore.setState({
      savedRecipes: [{ id: 'r1', name: 'kept', savedAt: 1, steps: [] }],
    });
    const before = useStore.getState().savedRecipes;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(useStore.getState().removeSavedRecipe('r1')).toBe(false);
    expect(useStore.getState().savedRecipes).toBe(before);

    spy.mockRestore();
  });
});
