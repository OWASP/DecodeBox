// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATIONS } from '../../engine/operations';
import { t } from '../../i18n/en';
import { useStore } from '../../store/useStore';
import { RecipeLibrary } from './RecipeLibrary';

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
});
