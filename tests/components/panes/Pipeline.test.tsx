// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../../src/engine/operations';
import { useStore } from '../../../src/store/useStore';
import { Pipeline } from '../../../src/components/panes/Pipeline';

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
    recipeView: 'visual',
    recipeDraft: null,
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
const editor = () => container.querySelector<HTMLTextAreaElement>('#recipe-text');

it('shows alignment only for UTF-16LE and remembers the selection', () => {
  act(() => { useStore.getState().addStep('strings'); });
  const encoding = container.querySelector<HTMLSelectElement>('section[aria-label="Extract strings"] select[id$="-Encoding"]')!;
  const alignment = () => container.querySelector<HTMLSelectElement>('select[id$="-Byte-Alignment"]');
  const select = (field: HTMLSelectElement, value: string) => {
    act(() => {
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  expect(encoding.value).toBe('ASCII');
  expect(alignment()).toBeNull();
  select(encoding, 'UTF-16LE');
  expect(alignment()?.value).toBe('Auto');
  select(alignment()!, 'Both');
  select(encoding, 'ASCII');
  expect(alignment()).toBeNull();
  select(encoding, 'UTF-16LE');
  expect(alignment()?.value).toBe('Both');
});

describe('switching to the text view', () => {
  it('has a keyboard-reachable button that names the view it opens', () => {
    expect(toggle().tagName).toBe('BUTTON');
    expect(toggle().getAttribute('aria-label')).toBe('Edit the recipe as text');
    toggle().focus();
    expect(document.activeElement).toBe(toggle());
  });

  it('shows the editor, then the step list again, and renames the button each time', () => {
    expect(editor()).toBeNull();

    act(() => toggle().click());
    expect(toggle().getAttribute('aria-label')).toBe('Back to the step list');
    expect(editor()).not.toBeNull();

    act(() => toggle().click());
    expect(toggle().getAttribute('aria-label')).toBe('Edit the recipe as text');
    expect(editor()).toBeNull();
  });
});

describe('leaving and returning', () => {
  it('keeps the view and the draft when the pane is unmounted', () => {
    act(() => toggle().click());
    act(() => useStore.getState().setRecipeDraft({ text: '[]', base: 'x' }));
    act(() => root.render(null));
    act(() => root.render(<Pipeline />));

    expect(editor()!.value).toBe('[]');
    expect(document.activeElement).not.toBe(editor());
  });

  it('focuses the editor on entry and the view button after Apply', () => {
    act(() => toggle().click());
    expect(document.activeElement).toBe(editor());

    act(() => useStore.getState().setRecipeDraft({ text: '[]', base: editor()!.value }));
    const apply = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Apply')!;
    act(() => apply.click());
    expect(editor()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('says in the step list that a draft is waiting', () => {
    act(() => useStore.getState().setRecipeDraft({ text: '[]', base: 'x' }));
    expect(container.textContent).toContain('Unapplied JSON draft');
  });

  it('offers a drop target in the step list only', () => {
    const drag = () => {
      const event = new Event('dragover', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', {
        value: { types: ['application/x-decodebox-op'] },
      });
      act(() => void container.querySelector('section')!.dispatchEvent(event));
      return event.defaultPrevented;
    };
    expect(drag()).toBe(true);
    act(() => toggle().click());
    expect(drag()).toBe(false);
  });
});
