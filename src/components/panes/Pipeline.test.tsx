// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../engine/operations';
import { useStore } from '../../store/useStore';
import { Pipeline } from './Pipeline';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const definition = OPERATIONS.find((op) => op.id === 'to-hex')!;
  useStore.setState({
    operations: OPERATIONS,
    autoBake: false,
    steps: [{ uid: 'a', opId: 'to-hex', args: definition.args.map((a) => ({ ...a })), disabled: false }],
    breakpoints: [],
    selectedStepUid: null,
  });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root.render(<Pipeline />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const toggle = () =>
  container.querySelector<HTMLButtonElement>(
    'button[aria-label="Edit the recipe as text"], button[aria-label="Back to the step list"]',
  )!;
const editor = () => container.querySelector('#recipe-text')!.parentElement!;

describe('switching to the text view', () => {
  it('has a keyboard-reachable button that names the view it opens', () => {
    expect(toggle().tagName).toBe('BUTTON');
    expect(toggle().getAttribute('aria-label')).toBe('Edit the recipe as text');
    toggle().focus();
    expect(document.activeElement).toBe(toggle());
  });

  it('shows the editor, then the step list again, and renames the button each time', () => {
    expect(editor().hasAttribute('hidden')).toBe(true);

    act(() => toggle().click());
    expect(toggle().getAttribute('aria-label')).toBe('Back to the step list');
    expect(editor().hasAttribute('hidden')).toBe(false);

    act(() => toggle().click());
    expect(toggle().getAttribute('aria-label')).toBe('Edit the recipe as text');
    expect(editor().hasAttribute('hidden')).toBe(true);
  });
});
