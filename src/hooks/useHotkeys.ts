import { useEffect } from 'react';
import { useStore } from '../store/useStore';

export function useHotkeys() {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const state = useStore.getState();
      const mod = event.ctrlKey || event.metaKey;

      if (event.key === 'Escape') {
        // The global shortcut runs in capture phase, before the menu handles Escape.
        if (state.dialog !== null || (event.target instanceof Element && event.target.closest('[role="menu"]'))) return;
        if (state.whyOpen) {
          state.toggleWhy();
          return;
        }
        if (state.outputMaximised) state.setOutputMaximised(false);
        return;
      }

      if (event.altKey && !mod && (event.key.toLowerCase() === 'c' || event.code === 'KeyC')) {
        event.preventDefault();
        copyOutput(state);
        return;
      }

      if (
        event.key.toLowerCase() === 'h' &&
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.repeat &&
        !event.getModifierState?.('AltGraph') &&
        !(event.ctrlKey && event.altKey) &&
        !isTextEntryTarget(event.target) &&
        (state.dialog === null || state.dialog === 'help')
      ) {
        event.preventDefault();
        state.setDialog(state.dialog === 'help' ? null : 'help');
        return;
      }

      if (!mod) return;

      switch (event.key.toLowerCase()) {
        case 'enter': {
          event.preventDefault();
          void state.runRecipe();
          return;
        }
        case 'c': {
          if (!event.shiftKey) return;
          event.preventDefault();
          copyOutput(state);
          return;
        }
        case 'b': {
          event.preventDefault();
          state.setSidebarOpen(!state.sidebarOpen);
          return;
        }
        case 'k': {
          event.preventDefault();
          state.focusSearch();
          return;
        }
        case 's': {
          event.preventDefault();
          state.setDialog('library');
          return;
        }
        case 'l': {
          event.preventDefault();
          state.setDialog('share');
          return;
        }
        default:
          return;
      }
    };

    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, []);
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest(
    'input, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], .monaco-editor, .cm-editor',
  ) !== null;
}

function copyOutput(state: ReturnType<typeof useStore.getState>) {
  const active = state.chain.find((l) => l.id === state.activeLayerId);
  const output =
    state.steps.length > 0 ? (state.bakeResult?.output ?? '') : (active?.output ?? '');
  if (!output) return;
  void navigator.clipboard.writeText(output).catch(() => undefined);
}
