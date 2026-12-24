// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../../src/engine/operations';
import { encodeShare } from '../../../src/lib/share';
import { useStore } from '../../../src/store/useStore';
import { SkippedStepsNotice } from '../../../src/components/layout/SkippedStepsNotice';

// The reproduction link from issue #101.
const ISSUE_LINK =
  '#s=LcoxCoAwDAXQu_w5GVxzAu8gDg4pLVRTYipC6d1dfPMbeCAL4YZsA9YgsKZ-RLGLk9vJkZVTj-6KSX8J46wv5k4oEKxaq2F-';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  useStore.setState({ operations: OPERATIONS, savedRecipesReady: true, steps: [], input: '', skippedShareSteps: [] });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root.render(<SkippedStepsNotice />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  location.hash = '';
  vi.unstubAllGlobals();
});

async function open(hash: string) {
  location.hash = hash;
  await act(() => useStore.getState().restoreFromUrl());
}

const stepIds = () => useStore.getState().steps.map((s) => s.opId);
const linkFor = (...ids: string[]) =>
  encodeShare(ids.map((opId) => ({ uid: opId, opId, args: [], disabled: false })), OPERATIONS, 'Hello');

describe('skipped shared steps notice', () => {
  it('reports one step for the link in #101 and restores the rest', async () => {
    await open(ISSUE_LINK);

    expect(container.textContent).toContain(
      '1 step was skipped because this version of DecodeBox doesn’t have: operation-from-the-future.',
    );
    expect(stepIds()).toEqual(['to-hex']);
    expect(useStore.getState().input).toBe('Hello');
  });

  it('counts every skipped step and names each operation once', async () => {
    await open(await linkFor('nope', 'to-hex', 'nada', 'nope'));

    expect(container.textContent).toContain('3 steps were skipped');
    expect(container.textContent).toContain('have: nope, nada.');
    expect(stepIds()).toEqual(['to-hex']);
  });

  it('limits how many names are listed', async () => {
    await open(await linkFor('a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'));

    expect(container.textContent).toContain('a1, a2, a3, a4, a5 and 2 more.');
  });

  it('shows nothing when every step is supported', async () => {
    await open(await linkFor('to-hex'));

    expect(stepIds()).toEqual(['to-hex']);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('can be dismissed without touching the recipe or input', async () => {
    await open(ISSUE_LINK);
    act(() => container.querySelector('button')!.click());

    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(stepIds()).toEqual(['to-hex']);
    expect(useStore.getState().input).toBe('Hello');
  });

  it('goes away when the recipe is replaced', async () => {
    await open(ISSUE_LINK);
    act(() => useStore.getState().setSteps([]));

    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('goes away when the recipe is cleared', async () => {
    await open(ISSUE_LINK);
    act(() => useStore.getState().clearRecipe());

    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});
