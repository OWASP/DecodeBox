// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../engine/operations';
import { useStore } from '../../store/useStore';
import { RecipeTextEditor } from './RecipeTextEditor';

let container: HTMLDivElement;
let root: Root;
let done: () => void;

function step(opId: string, uid: string) {
  const definition = OPERATIONS.find((op) => op.id === opId)!;
  return { uid, opId, args: definition.args.map((a) => ({ ...a })), disabled: false };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  done = vi.fn<() => void>();
  useStore.setState({
    operations: OPERATIONS,
    autoBake: false,
    steps: [step('to-hex', 'keep-me')],
    breakpoints: ['keep-me', 'gone'],
    selectedStepUid: 'keep-me',
    skippedShareSteps: [],
  });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root.render(<RecipeTextEditor onDone={done} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const area = () => container.querySelector('textarea')!;
const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === label)!;

function type(value: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(area(), value);
    area().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('recipe text editor', () => {
  it('opens with the current recipe as JSON', () => {
    expect(JSON.parse(area().value)).toEqual([{ op: 'to-hex' }]);
    expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
  });

  it('applies valid text, keeping the step identity and dropping stale state', () => {
    type('[{"op":"to-hex","args":{"Delimiter":"Comma"}}]');
    expect((button('Apply') as HTMLButtonElement).disabled).toBe(false);
    act(() => button('Apply').click());

    const { steps, breakpoints, selectedStepUid } = useStore.getState();
    expect(steps.map((s) => s.uid)).toEqual(['keep-me']);
    expect(steps[0]!.args.find((a) => a.name === 'Delimiter')!.value).toBe('Comma');
    expect(breakpoints).toEqual(['keep-me']);
    expect(selectedStepUid).toBe('keep-me');
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('shows the error and leaves the recipe alone while the text is invalid', () => {
    type('[{"op":"nope"}]');

    expect(container.querySelector('[role="alert"]')!.textContent).toContain('no operation called "nope"');
    expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
    expect(useStore.getState().steps.map((s) => s.opId)).toEqual(['to-hex']);
  });

  it('keeps an unapplied draft while hidden and when shown again', () => {
    type('[{"op":"to-hex","args":{"Delimiter":"Colon"}}]');

    act(() => root.render(<RecipeTextEditor onDone={done} hidden />));
    expect(container.firstElementChild!.hasAttribute('hidden')).toBe(true);
    expect(useStore.getState().steps[0]!.args.find((a) => a.name === 'Delimiter')!.value).toBe('Space');

    act(() => root.render(<RecipeTextEditor onDone={done} />));
    expect(container.firstElementChild!.hasAttribute('hidden')).toBe(false);
    expect(area().value).toContain('Colon');
    expect((button('Apply') as HTMLButtonElement).disabled).toBe(false);
  });

  it('counts an applied draft as saved, whatever its formatting', () => {
    type('[ {"op" : "to-hex" , "args":{"Delimiter":"Comma"}} ]');
    act(() => button('Apply').click());

    expect(JSON.parse(area().value)).toEqual([{ op: 'to-hex', args: { Delimiter: 'Comma' } }]);
    expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
  });

  it('discards an edit', () => {
    type('[]');
    act(() => button('Discard changes').click());

    expect(JSON.parse(area().value)).toEqual([{ op: 'to-hex' }]);
    expect(useStore.getState().steps).toHaveLength(1);
  });

  it('follows a change made elsewhere until the person starts typing', () => {
    act(() => useStore.setState({ steps: [step('to-hex', 'keep-me'), step('from-hex', 'b')] }));
    expect(JSON.parse(area().value)).toHaveLength(2);

    type('[]');
    act(() => useStore.setState({ steps: [step('to-hex', 'keep-me')] }));
    expect(area().value).toBe('[]');
  });
});
