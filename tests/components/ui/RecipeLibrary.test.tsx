// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../../src/engine/operations';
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
