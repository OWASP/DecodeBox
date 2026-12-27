// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../../../src/store/useStore';
import App from '../../../src/app/App';

let root: Root;
let container: HTMLDivElement;

function stubDesktop(desktop: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  useStore.setState({ activity: 'operations', view: 'workspace', mobilePane: 'input', input: '' });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('mobile Search/CTF navigation', () => {
  it('keeps all five tabs mounted and opens each pane directly from Search', async () => {
    stubDesktop(false);
    await act(() => root.render(<App />));

    const nav = container.querySelector('nav[aria-label="Workspace panes"]')!;
    const paneBars = () => [...container.querySelectorAll('nav[aria-label="Workspace panes"]')];
    const tabs = [...nav.querySelectorAll('button')];
    expect(tabs.map(tab => tab.textContent)).toEqual(['Input', 'Recipe', 'Output', 'Operations', 'Search']);
    const clickTab = (name: string) => act(() => tabs.find(tab => tab.textContent === name)!.click());
    const activeTabs = () => [...nav.querySelectorAll('[aria-current="page"]')].map(tab => tab.textContent);
    expect(activeTabs()).toEqual(['Input']);

    for (const [name, selector] of Object.entries({
      Input: '#decodebox-input',
      Recipe: 'section[aria-label="Recipe"]',
      Output: '[aria-label="Output content"]',
      Operations: 'section[aria-label="Operations"]',
    })) {
      clickTab('Search');
      expect(paneBars()).toEqual([nav]);
      expect(activeTabs()).toEqual(['Search']);
      expect(container.querySelector('main h2')?.textContent).toBe('Nothing to work on yet');
      expect(container.textContent).not.toContain('Back to workspace');

      clickTab(name);
      expect(paneBars()).toEqual([nav]);
      expect(container.querySelector(selector)).not.toBeNull();
      expect(activeTabs()).toEqual([name]);
    }
  });

  it('highlights Search when the app opens there with a previously selected pane', async () => {
    stubDesktop(false);
    useStore.setState({ activity: 'search', view: 'ctf', mobilePane: 'recipe' });
    await act(() => root.render(<App />));

    const active = container.querySelectorAll('nav[aria-label="Workspace panes"] [aria-current="page"]');
    expect([...active].map(tab => tab.textContent)).toEqual(['Search']);
    expect(container.querySelector('main h2')?.textContent).toBe('Nothing to work on yet');
  });

  it('uses the existing activity rail for Search on desktop', async () => {
    stubDesktop(true);
    await act(() => root.render(<App />));
    const rail = container.querySelector('nav[aria-label="Views"]')!;
    act(() => rail.querySelector<HTMLButtonElement>('[aria-label="Search"]')!.click());
    expect(container.querySelector('main h2')?.textContent).toBe('Nothing to work on yet');
    expect(container.querySelector('[aria-label="Workspace panes"]')).toBeNull();
    act(() => rail.querySelector<HTMLButtonElement>('[aria-label="Explorer"]')!.click());
    expect(container.querySelector('#decodebox-input')).not.toBeNull();
  });
});
