// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecipeStep } from '../../../src/engine/types';
import { OPERATIONS } from '../../../src/engine/operations';
import { watchInput } from '../../../src/hooks/useAnalysis';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';
import { RecipeLibrary } from '../../../src/components/ui/RecipeLibrary';

let container: HTMLDivElement;
let root: Root;

const SAVED_RECIPES = [
  {
    id: 'r-1',
    name: 'Log unpacker',
    steps: [
      { uid: 's-1', opId: 'from-base64', args: [], disabled: false },
      { uid: 's-2', opId: 'gunzip', args: [], disabled: false },
    ],
    savedAt: 1,
  },
  {
    id: 'r-2',
    name: 'Hex decoder',
    steps: [{ uid: 's-3', opId: 'from-hex', args: [], disabled: false }],
    savedAt: 2,
  },
  {
    id: 'r-3',
    name: 'URL cleaner',
    steps: [{ uid: 's-4', opId: 'url-decode', args: [], disabled: false }],
    savedAt: 3,
  },
];

function nameInput() {
  return container.querySelector<HTMLInputElement>('form input')!;
}

function submitSave() {
  act(() => container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
}

function searchInput() {
  return container.querySelector<HTMLInputElement>(
    `input[aria-label="${t.library.searchPlaceholder}"]`,
  )!;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function recipeNames() {
  return Array.from(container.querySelectorAll('ul li button span:first-child')).map(
    (el) => el.textContent,
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.setItem('decodebox-recipes', JSON.stringify(SAVED_RECIPES));
  useStore.setState({
    operations: OPERATIONS,
    savedRecipes: SAVED_RECIPES,
    savedRecipesReady: true,
    steps: [],
    chain: [],
    dialog: 'library',
  });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  useStore.setState(useStore.getInitialState(), true);
  localStorage.removeItem('decodebox-recipes');
  vi.unstubAllGlobals();
});

describe('RecipeLibrary', () => {
  it('filters saved recipes by name or operation case-insensitively and restores order when cleared', () => {
    act(() => {
      root.render(<RecipeLibrary />);
    });

    expect(recipeNames()).toEqual(['Log unpacker', 'Hex decoder', 'URL cleaner']);

    act(() => {
      setInputValue(searchInput(), 'gunzip');
    });
    expect(recipeNames()).toEqual(['Log unpacker']);

    act(() => {
      setInputValue(searchInput(), 'DECODER');
    });
    expect(recipeNames()).toEqual(['Hex decoder']);

    act(() => {
      setInputValue(searchInput(), '');
    });
    expect(recipeNames()).toEqual(['Log unpacker', 'Hex decoder', 'URL cleaner']);
  });

  it('shows a no-matching-recipes message when nothing matches the search query', () => {
    act(() => {
      root.render(<RecipeLibrary />);
    });

    act(() => {
      setInputValue(searchInput(), 'nonexistent-op');
    });

    expect(recipeNames()).toEqual([]);
    expect(container.textContent).toContain(t.library.noMatches);
  });

  it('loads the targeted recipe when clicking a filtered result that is not first in the full list', () => {
    act(() => {
      root.render(<RecipeLibrary />);
    });

    act(() => {
      setInputValue(searchInput(), 'decoder');
    });
    expect(recipeNames()).toEqual(['Hex decoder']);

    act(() => {
      container.querySelector<HTMLButtonElement>('ul li button')!.click();
    });

    expect(useStore.getState().steps.map((s) => s.opId)).toEqual(['from-hex']);
  });

  it('deletes the targeted filtered recipe and restores the remaining order when cleared', () => {
    act(() => {
      root.render(<RecipeLibrary />);
    });

    act(() => {
      setInputValue(searchInput(), 'decoder');
    });
    expect(recipeNames()).toEqual(['Hex decoder']);

    act(() => {
      container
        .querySelector<HTMLButtonElement>(`button[aria-label="${t.library.remove('Hex decoder')}"]`)!
        .click();
    });

    expect(useStore.getState().savedRecipes.map((r) => r.id)).toEqual(['r-1', 'r-3']);
    expect(container.textContent).toContain(t.library.noMatches);

    act(() => {
      setInputValue(searchInput(), '');
    });
    expect(recipeNames()).toEqual(['Log unpacker', 'URL cleaner']);
  });
});

function step(opId: string, args: RecipeStep['args'] = [], disabled = false): RecipeStep {
  return { uid: crypto.randomUUID(), opId, args, disabled };
}

function inspect(index = 0) {
  const button = container.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')[index];
  if (!button) throw new Error('Missing saved recipe disclosure');
  act(() => button.click());
  expect(button.getAttribute('aria-expanded')).toBe('true');
  return document.getElementById(button.getAttribute('aria-controls')!)!;
}

function compare(steps: RecipeStep[], saved: RecipeStep[]) {
  useStore.setState({ steps, savedRecipes: [{ ...SAVED_RECIPES[0]!, steps: saved }] });
  act(() => root.render(<RecipeLibrary />));
  return inspect();
}

describe('saved recipe inspection', () => {
  it('compares repeated operations by position without touching a paused workbench', () => {
    const off = () => step('url-decode', [{ name: 'Treat + as space', type: 'boolean', value: false }]);
    const xor = (value: string) => step('xor', [{ name: 'Key', type: 'option', value, options: [value] }]);
    const steps = [off(), off(), xor('marker-left'), step('to-hex')];
    const saved = [off(), step('url-decode'), xor('marker-right'), step('to-hex', [], true)];
    useStore.setState({
      steps, autoBake: false, breakpoints: [steps[1]!.uid], pausedAt: 1,
      recipeDraft: { text: '[', base: '[]' }, savedRecipes: [{ ...SAVED_RECIPES[0]!, steps: saved }],
    });
    act(() => root.render(<RecipeLibrary />));
    const before = useStore.getState();
    const write = vi.spyOn(localStorage, 'setItem');
    const details = inspect();
    expect(details.textContent).toContain('3 changes in 4 steps');
    expect(details.textContent).not.toContain('Step 1');
    expect(details.textContent).toContain('Step 2 · URL Decode · Treat + as space · Off → On');
    expect(details.textContent).toContain('Step 3 · XOR · Key changed');
    expect(details.textContent).toContain('Step 4 · To Hex · Enabled → Disabled');
    expect(container.outerHTML).not.toContain('marker-');
    expect(useStore.getState()).toBe(before);
    expect(write).not.toHaveBeenCalled();
  });

  it('previews the filtered saved steps even with a detected chain and switches rows', () => {
    const layer = {
      id: 'x', depth: 0, format: '', confidence: 1, byteLength: 0,
      output: '', evidence: [], children: [], steps: [step('xor')],
    };
    useStore.setState({ chain: [layer, layer] });
    act(() => root.render(<RecipeLibrary />));
    expect(inspect().textContent).toContain('Step 2 · Gunzip · Enabled');
    expect(inspect(1).textContent).toContain('Step 1 · From Hex');
    expect(container.querySelectorAll('[aria-expanded=true]')).toHaveLength(1);
    act(() => setInputValue(searchInput(), 'cleaner'));
    expect(container.querySelector('[aria-expanded=true]')).toBeNull();
    expect(inspect().textContent).toContain('Step 1 · URL Decode');
  });

  it.each([
    [['url-decode', 'from-hex', 'xor'], ['url-decode', 'url-decode', 'xor', 'to-hex'], 'Step 2 · From Hex → URL Decode'],
    [['xor'], ['to-hex'], 'Step 1 · XOR → To Hex'],
    [['xor'], ['xor', 'to-hex'], 'Step 2 · End → To Hex'],
    [['xor'], [], 'Step 1 · XOR → End'],
  ] as const)('stops at the first mismatch for %j versus %j', (left, right, first) => {
    const details = compare(left.map(id => step(id)), right.map(id => step(id)));
    expect(details.textContent).toContain(`Applied (${left.length}) → Saved (${right.length})`);
    expect(details.textContent).toContain(first);
  });

  it('resolves omitted defaults and ignores dormant alignment', () => {
    const details = compare([step('xor'), step('strings'), step('url-decode')], [
      step('xor', [{ name: 'Key', type: 'toggleString', value: '', toggleValue: 'Hex' }]),
      step('strings', [{ name: 'Byte Alignment', type: 'option', value: 'Odd' }]),
      step('url-decode', [{ name: 'Treat + as space', type: 'boolean', value: true }]),
    ]);
    expect(details.textContent).toContain('No differences');
  });

  it('distinguishes formats, zero and active options while withholding untrusted values', () => {
    const recipe = (left: boolean) => {
      const value = left ? 'marker-a' : 'marker-b';
      const toggleValue = left ? 'Hex' : 'UTF-8';
      const args: RecipeStep['args'] = [
        { name: 'Encoding', type: 'option', value: 'UTF-16LE' },
        { name: 'Byte Alignment', type: 'option', value: left ? 'Even' : 'Odd' },
        { name: 'Minimum length', type: 'number', value: left ? 0 : 4 },
      ];
      return [
        step('strings', left ? args : args.reverse()),
        step('derive-hkdf-key', [{ name: 'Info', type: 'toggleString', value: 'marker-same', toggleValue }]),
        step('xor', [{ name: 'Key', type: 'toggleString', value: '', toggleValue }]),
        step('comment', [{ name: 'Text', type: 'textarea', value }], true),
        step('find-replace', [{ name: 'Find', type: 'string', value: left ? '' : value }]),
        step('to-hex', left ? [{ name: 'Delimiter', type: 'option', value }] : []),
      ];
    };
    const details = compare(recipe(true), recipe(false));
    for (const change of [
      'Even → Odd', '0 → 4', 'Info format · Hex → UTF-8', 'Key format changed',
      'Text changed', 'Find changed', 'Delimiter changed',
    ]) {
      expect(details.textContent).toContain(change);
    }
    expect(details.outerHTML).not.toContain('marker-');
  });

  it('keeps a reimported recipe collapsed after deleting its expanded row', () => {
    act(() => root.render(<RecipeLibrary />));
    const exported = useStore.getState().exportRecipes();
    inspect();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Delete Log unpacker"]')!.click());
    act(() => { useStore.getState().importRecipes(exported); });
    expect(recipeNames()).toContain('Log unpacker');
    expect(container.querySelector('[aria-expanded=true]')).toBeNull();
  });

  it('keeps the oldest recipe collapsed when reimported after Save evicts it', () => {
    const savedRecipes = Array.from({ length: 100 }, (_, i) => ({
      id: String(i), name: `Copy ${i}`, steps: [step('from-hex')], savedAt: 100 - i,
    }));
    localStorage.setItem('decodebox-recipes', JSON.stringify(savedRecipes));
    useStore.setState({ savedRecipes, steps: [step('url-decode')] });
    const exported = useStore.getState().exportRecipes();
    act(() => root.render(<RecipeLibrary />));
    expect(inspect(99).textContent).toContain('URL Decode → From Hex');
    expect(container.querySelectorAll('[aria-expanded=true]')).toHaveLength(1);

    act(() => setInputValue(nameInput(), 'New copy'));
    submitSave();
    const saved = useStore.getState().savedRecipes;
    expect(saved).toHaveLength(100);
    expect(saved[0]?.name).toBe('New copy');
    expect(saved.some(recipe => recipe.id === '99')).toBe(false);

    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Delete New copy"]')!.click());
    act(() => {
      expect(useStore.getState().importRecipes(exported)).toEqual({ imported: 1, skipped: 99 });
    });
    expect(useStore.getState().savedRecipes[99]?.id).toBe('99');
    const restored = container.querySelector('[aria-label="Compare Copy 99"]');
    expect(restored?.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[aria-expanded=true]')).toBeNull();
    expect(inspect(99).textContent).toContain('URL Decode → From Hex');
  });

  it('preserves details and name on save failure and collapses a surviving row on success', () => {
    useStore.setState({ steps: [step('url-decode')] });
    act(() => root.render(<RecipeLibrary />));
    const details = inspect(1);
    act(() => setInputValue(nameInput(), 'Retry'));
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('Storage full');
    });
    submitSave();
    expect(container.textContent).toContain('Could not save recipe to browser storage.');
    expect(nameInput().value).toBe('Retry');
    expect(container.contains(details)).toBe(true);

    submitSave();
    expect(recipeNames()).toEqual(['Retry', 'Log unpacker', 'Hex decoder', 'URL cleaner']);
    expect(nameInput().value).toBe('');
    expect(container.textContent).not.toContain('Could not save recipe to browser storage.');
    expect(container.querySelector('[aria-expanded=true]')).toBeNull();
  });


  it('leaves pending Auto-run on its original schedule', () => {
    vi.useFakeTimers();
    const before = useStore.getState();
    const runRecipe = vi.fn(async () => {});
    const analyse = vi.fn(async () => {});
    useStore.setState({ autoBake: true, runRecipe, analyse, steps: [step('xor')] });
    const stop = watchInput();
    try {
      useStore.getState().setInput('A+B');
      vi.advanceTimersByTime(200);
      act(() => root.render(<RecipeLibrary />));
      const pending = useStore.getState();
      inspect();
      inspect(1);
      expect(useStore.getState()).toBe(pending);
      expect(runRecipe).not.toHaveBeenCalled();
      expect(analyse).not.toHaveBeenCalled();
      vi.advanceTimersByTime(20);
      expect(runRecipe).toHaveBeenCalledOnce();
      expect(analyse).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      stop();
      useStore.setState(before);
      vi.useRealTimers();
    }
  });


  it('does not assume equality without a catalogue', () => {
    useStore.setState({ operations: [] });
    expect(compare([step('marker-op')], [step('marker-op')]).textContent).toContain('Unavailable');
    expect(container.outerHTML).not.toContain('marker-op');
  });
});
