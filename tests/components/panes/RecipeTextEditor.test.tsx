// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../../src/engine/operations';
import { useStore } from '../../../src/store/useStore';
import { RecipeTextEditor } from '../../../src/components/panes/RecipeTextEditor';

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
    recipeDraft: null,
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

/** Takes the editor off the page, as switching panes does, then brings it back. */
function remount(meanwhile: () => void = () => undefined) {
  act(() => root.render(null));
  act(meanwhile);
  act(() => root.render(<RecipeTextEditor onDone={done} />));
}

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

  it.each(['', '  \n\t'])('requires an explicit [] to clear the recipe instead of %j', (blank) => {
    const before = useStore.getState();
    type(blank);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('[]');
    expect(button('Apply').disabled).toBe(true);
    act(() => button('Apply').click());
    expect(useStore.getState().steps).toBe(before.steps);
    expect(useStore.getState().breakpoints).toBe(before.breakpoints);
    expect(useStore.getState().selectedStepUid).toBe(before.selectedStepUid);
    expect(done).not.toHaveBeenCalled();
  });

  it('warns about an inherited format without echoing it or blocking unrelated edits', () => {
    const original = step('salsa20', 'legacy');
    original.args.find((arg) => arg.name === 'Key')!.toggleValue = 'private-format';
    act(() => useStore.setState({ steps: [original] }));
    type(JSON.stringify([...JSON.parse(area().value), { op: 'to-hex' }]));

    const status = container.querySelector('[role="status"]')!.textContent;
    expect(status).toContain('Step 1');
    expect(status).toContain('"Key"');
    expect(status).not.toContain('private-format');
    expect(area().hasAttribute('aria-invalid')).toBe(false);
    expect(button('Apply').disabled).toBe(false);
    act(() => button('Apply').click());
    expect(useStore.getState().steps[0]).toEqual(original);
    expect(useStore.getState().steps).toHaveLength(2);
  });

  it('clears a draft when reverting to the current recipe', () => {
    const current = area().value;
    type('[]');
    type(current);
    expect(useStore.getState().recipeDraft).toBeNull();
    expect(button('Apply').disabled).toBe(true);
  });

  it('keeps an unapplied draft across unmount and remount', () => {
    type('[{"op":"to-hex","args":{"Delimiter":"Colon"}}]');
    remount();
    expect(area().value).toContain('Colon');
    expect(button('Apply').disabled).toBe(false);
  });

  describe('when the recipe changes under a draft', () => {
    const DRAFT = '[{"op":"to-hex","args":{"Delimiter":"Comma"}}]';

    beforeEach(() => {
      type(DRAFT);
      remount(() => useStore.getState().toggleStep('keep-me'));
    });

    it('keeps the draft, warns, and offers no plain Apply', () => {
      expect(area().value).toBe(DRAFT);
      expect(container.querySelector('[role="alert"]')!.textContent).toContain('recipe changed');
      expect(button('Apply')).toBeUndefined();
      expect(container.textContent).toContain('Run and Ctrl/⌘+Enter use the current recipe');
      expect(useStore.getState().steps[0]!.disabled).toBe(true);
    });

    it('keeps the conflict when the draft returns to its original base', () => {
      const { base } = useStore.getState().recipeDraft!;
      type(base);
      remount();
      expect(area().value).toBe(base);
      expect(button('Reload current recipe')).toBeDefined();
      expect(button('Overwrite with draft').disabled).toBe(false);
      expect(useStore.getState().steps[0]!.disabled).toBe(true);
    });

    it('reloads the current recipe on request', () => {
      act(() => button('Reload current recipe').click());
      expect(JSON.parse(area().value)).toEqual([{ op: 'to-hex', disabled: true }]);
      expect(useStore.getState().recipeDraft).toBeNull();
    });

    it('overwrites only on request', () => {
      act(() => button('Overwrite with draft').click());
      expect(useStore.getState().steps[0]!.disabled).toBe(false);
      expect(useStore.getState().recipeDraft).toBeNull();
    });

    it('stays in conflict through further changes, including Clear', () => {
      act(() => useStore.getState().clearRecipe());
      expect(area().value).toBe(DRAFT);
      expect(button('Overwrite with draft')).toBeDefined();
    });
  });

  it('round-trips several steps with disabled steps, settings and toggles', () => {
    const recipe = [
      { op: 'to-hex', args: { Delimiter: 'Comma' }, disabled: true },
      { op: 'salsa20', args: { Key: 'k' }, toggles: { Key: 'UTF-8', Nonce: 'Base64' } },
      { op: 'from-hex' },
    ];
    type(JSON.stringify(recipe));
    act(() => button('Apply').click());
    expect(JSON.parse(area().value)).toEqual(recipe);
  });

  it('never changes or runs the recipe while typing, and runs an applied edit once', () => {
    const run = vi.fn(async () => undefined);
    const original = useStore.getState().runRecipe;
    useStore.setState({ autoBake: true, runRecipe: run });
    const before = useStore.getState().steps;

    type('[{"op":');
    type('[]');
    expect(useStore.getState().steps).toBe(before);
    expect(run).not.toHaveBeenCalled();

    act(() => button('Apply').click());
    expect(run).toHaveBeenCalledTimes(1);
    useStore.setState({ runRecipe: original });
  });

  it('runs a non-empty applied edit exactly once', () => {
    const run = vi.fn(async () => undefined);
    const original = useStore.getState().runRecipe;
    useStore.setState({ autoBake: true, runRecipe: run });

    type('[{"op":"to-hex","args":{"Delimiter":"Comma"}}]');
    expect(run).not.toHaveBeenCalled();
    act(() => button('Apply').click());

    expect(run).toHaveBeenCalledTimes(1);
    useStore.setState({ runRecipe: original });
  });

  it('drops the selection and breakpoint of a removed step', () => {
    type('[]');
    act(() => button('Apply').click());
    expect(useStore.getState().steps).toEqual([]);
    expect(useStore.getState().selectedStepUid).toBeNull();
    expect(useStore.getState().breakpoints).toEqual([]);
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

  describe('keyboard and screen readers', () => {
    it('labels the text area and uses real buttons', () => {
      const label = container.querySelector('label[for="recipe-text"]');
      expect(label?.textContent).toBe('Recipe as JSON');
      expect(area().id).toBe('recipe-text');
      for (const control of container.querySelectorAll('button')) {
        expect(control.getAttribute('type')).toBe('button');
        expect(control.textContent?.trim()).not.toBe('');
      }
    });

    it('can be focused in order and the enabled buttons take focus', () => {
      area().focus();
      expect(document.activeElement).toBe(area());

      type('[]');
      for (const label of ['Discard changes', 'Apply']) {
        const control = button(label) as HTMLButtonElement;
        expect(control.disabled).toBe(false);
        control.focus();
        expect(document.activeElement).toBe(control);
      }
    });

    it('announces an invalid draft and links it to the text area', () => {
      type('[{"op":"nope"}]');

      const alert = container.querySelector('[role="alert"]')!;
      expect(area().getAttribute('aria-invalid')).toBe('true');
      expect(area().getAttribute('aria-describedby')).toBe(alert.id);
      expect(alert.textContent).toContain('nope');
    });

    it('reports a valid draft politely, without an alert', () => {
      type('[]');

      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(container.querySelector('[role="status"]')!.textContent).toContain('Ready to apply.');
      expect(area().getAttribute('aria-invalid')).toBeNull();
    });
  });

  describe('right-to-left layout', () => {
    it('keeps the JSON left to right', () => {
      expect(area().getAttribute('dir')).toBe('ltr');
    });

    it('uses no physical left/right styling', () => {
      const source = readFileSync('src/components/panes/RecipeTextEditor.tsx', 'utf8');
      const physical = /(?:^|[\s"'`])-?(?:m[lr]|p[lr]|left|right|text-left|text-right|float-(?:left|right)|rounded-[lr]|rounded-(?:t|b)[lr]|border-[lr]|scroll-m[lr]|scroll-p[lr])(?:-|[\s"'`])/;
      expect(source).not.toMatch(physical);
    });
  });
});
