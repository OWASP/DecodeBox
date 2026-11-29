// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../../store/useStore';
import { MobileTabs } from './MobileTabs';
import { CtfView } from '../ctf/CtfView';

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
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('mobile Search/CTF navigation', () => {
  it('opens the CTF view from the mobile tab bar', async () => {
    stubDesktop(false);
    root = createRoot(container);
    await act(() => root.render(<MobileTabs />));

    const search = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Search');
    expect(search).toBeDefined();

    act(() => search!.click());
    expect(useStore.getState().view).toBe('ctf');
  });

  it('returns to the workspace from the CTF view on mobile', async () => {
    stubDesktop(false);
    useStore.setState({ activity: 'search', view: 'ctf' });
    root = createRoot(container);
    await act(() => root.render(<CtfView />));

    const back = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Back to workspace'),
    );
    expect(back).toBeDefined();

    act(() => back!.click());
    expect(useStore.getState().view).toBe('workspace');
  });
});
