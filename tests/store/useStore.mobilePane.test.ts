// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const paneKey = 'decodebox-mobile-pane';

async function freshStore() {
  vi.resetModules();
  return (await import('../../src/store/useStore')).useStore;
}

describe('mobile pane persistence', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('starts in Input on a fresh installation', async () => {
    expect((await freshStore()).getInitialState()).toMatchObject({ mobilePane: 'input', view: 'workspace' });
  });

  it.each(['recipe', 'output', 'operations', 'input'] as const)('restores %s on initialization', async (pane) => {
    const store = await freshStore();
    store.getState().setMobilePane(pane === 'input' ? 'recipe' : 'input');
    store.getState().setMobilePane(pane);
    expect(localStorage.getItem(paneKey)).toBe(JSON.stringify(pane));
    expect((await freshStore()).getInitialState()).toMatchObject({ mobilePane: pane, view: 'workspace' });
  });

  it('restores Search without losing the last workspace pane, then restores Recipe after leaving Search', async () => {
    const store = await freshStore();
    store.getState().setMobilePane('output');
    store.getState().setActivity('search');
    expect(localStorage.getItem(paneKey)).toBe('"output"');

    const reopened = await freshStore();
    expect(reopened.getInitialState()).toMatchObject({ mobilePane: 'output', activity: 'search', view: 'ctf' });
    reopened.getState().setMobilePane('recipe');
    reopened.getState().setActivity('operations');
    expect((await freshStore()).getInitialState()).toMatchObject({ mobilePane: 'recipe', view: 'workspace' });
  });

  it.each(['bad json', '"search"', '"unknown"', 'null', '42', '["output"]', '{}'])(
    'falls back to Input for stored value %s',
    async (raw) => {
      localStorage.setItem(paneKey, raw);
      expect((await freshStore()).getInitialState().mobilePane).toBe('input');
    },
  );

  it('can still switch panes when storage is unavailable', async () => {
    vi.stubGlobal('localStorage', undefined);
    const store = await freshStore();
    expect(store.getInitialState().mobilePane).toBe('input');
    store.getState().setMobilePane('output');
    expect(store.getState().mobilePane).toBe('output');
  });

  it('keeps the desktop Detection activity independent of the mobile pane', async () => {
    const store = await freshStore();
    store.getState().setMobilePane('recipe');
    store.getState().setActivity('detection');
    expect((await freshStore()).getInitialState()).toMatchObject({
      mobilePane: 'recipe', activity: 'detection', view: 'workspace',
    });
  });
});
