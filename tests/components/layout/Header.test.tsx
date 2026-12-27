// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHotkeys } from '../../../src/hooks/useHotkeys';
import { t } from '../../../src/i18n/en';
import { useStore } from '../../../src/store/useStore';
import { Workspace } from '../../../src/components/layout/Workspace';
import { Header } from '../../../src/components/layout/Header';

const labels = [t.header.download, t.header.documentation, t.header.theme, t.header.help, t.header.github];
let container: HTMLDivElement;
let root: Root;

function WorkbenchHeader() {
  useHotkeys();
  return <Header />;
}

function SearchWorkbench() {
  useHotkeys();
  return (
    <>
      <Header />
      <Workspace />
    </>
  );
}

function mount(desktop: boolean, prefersDark = false, includeWorkspace = false) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)' ? desktop : prefersDark,
    addEventListener() {},
    removeEventListener() {},
  }));
  act(() => root.render(includeWorkspace ? <SearchWorkbench /> : <WorkbenchHeader />));
}

function action(label: string) {
  return container.querySelector<HTMLElement>(`[aria-label="${label}"]:is(a,button)`)!;
}

function key(element: HTMLElement, value: string) {
  act(() => element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })));
}

function click(element: HTMLElement) {
  act(() => element.click());
}

function checkLinks() {
  const docs = action(t.header.documentation);
  expect(docs.tagName).toBe('A');
  expect(docs.getAttribute('href')).toBe('/docs/');
  expect(docs.getAttribute('target')).toBeNull();
  expect(docs.title).toBe(t.header.documentation);
  const github = action(t.header.github);
  expect(github.getAttribute('href')).toBe('https://github.com/OWASP/DecodeBox');
  expect(github.getAttribute('target')).toBe('_blank');
  expect(github.getAttribute('rel')).toContain('noopener');
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  useStore.setState({ dialog: null, theme: 'system', outputMaximised: false, whyOpen: false });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

describe('workbench header', () => {
  it('places the current-tab Documentation link next to Download on desktop', () => {
    mount(true);
    expect(action(t.header.download).nextElementSibling).toBe(action(t.header.documentation));
    expect(action(t.header.menu)).toBeNull();
    checkLinks();
    click(action(t.header.help));
    expect(useStore.getState().dialog).toBe('help');
  });

  it('opens the operations sidebar and focuses search when the navbar button is clicked', async () => {
    await useStore.getState().loadOperations();
    useStore.setState({ sidebarOpen: false, activity: 'detection', mobilePane: 'input' });
    mount(true, false, true);

    const search = () => container.querySelector(`input[aria-label="${t.operations.search}"]`);
    expect(search()).toBeNull();
    click(container.querySelector('header button')!);

    await vi.waitFor(() => {
      expect(useStore.getState().sidebarOpen).toBe(true);
      expect(useStore.getState().activity).toBe('operations');
      expect(document.activeElement).toBe(search());
    }, { timeout: 1000 });
  });

  it('offers the five actions only inside the mobile menu and preserves their effects', () => {
    mount(false, true);
    const trigger = action(t.header.menu);
    for (const label of labels) expect(action(label)).toBeNull();
    click(trigger);
    const menu = container.querySelector('[role="menu"]')!;
    expect(trigger.getAttribute('aria-controls')).toBe(menu.id);
    expect([...menu.querySelectorAll('[role="menuitem"]')].map(item => item.textContent)).toEqual(labels);
    checkLinks();
    click(action(t.header.theme));
    expect(useStore.getState().theme).toBe('light');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    click(trigger);
    click(action(t.header.theme));
    expect(useStore.getState().theme).toBe('dark');
    click(trigger);
    click(action(t.header.download));
    expect(useStore.getState().dialog).toBe('download');
    click(trigger);
    click(action(t.header.help));
    expect(useStore.getState().dialog).toBe('help');
  });

  it('supports keyboard entry, wrapping, Home, End and Escape without changing workspace state', () => {
    mount(false);
    const trigger = action(t.header.menu);
    useStore.setState({ outputMaximised: true });
    key(trigger, 'ArrowUp');
    expect(document.activeElement).toBe(action(t.header.github));
    key(action(t.header.github), 'ArrowDown');
    expect(document.activeElement).toBe(action(t.header.download));
    key(action(t.header.download), 'ArrowUp');
    expect(document.activeElement).toBe(action(t.header.github));
    key(action(t.header.github), 'Home');
    expect(document.activeElement).toBe(action(t.header.download));
    key(action(t.header.download), 'End');
    expect(document.activeElement).toBe(action(t.header.github));
    key(action(t.header.github), 'Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(useStore.getState().outputMaximised).toBe(true);
  });

  it('dismisses on an outside pointer press or when focus leaves the menu', () => {
    mount(false);
    const trigger = action(t.header.menu);
    key(trigger, 'ArrowDown');
    expect(document.activeElement).toBe(action(t.header.download));
    act(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    expect(container.querySelector('[role="menu"]')).toBeNull();
    click(trigger);
    const outside = document.createElement('button');
    container.after(outside);
    try {
      act(() => outside.focus());
      expect(document.activeElement).toBe(outside);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
    } finally {
      outside.remove();
    }
  });
});
