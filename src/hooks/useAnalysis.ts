import { useEffect } from 'react';
import { useStore } from '../store/useStore';

const DEBOUNCE_MS = 220;

/*
 * Re-runs everything once the input stops changing.
 *
 * Switching views is not a change. It used to be, and opening the Search view
 * then started a second deeper pass 220 ms after the one the view starts for
 * itself — reading the search box at whatever point the typing had reached. A
 * screen recording caught it answering for "f" while the box said "flag{".
 * The view is read when the input changes, not when the timer fires, so opening
 * the view inside those 220 ms does not bring the second pass back.
 *
 * Cancelling a delayed run only makes the displayed result stale if an
 * input edit is still unprocessed. Enabling Auto-run also schedules a timer,
 * and a manual run can refresh the result before the timer fires.
 */
export function watchInput(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pendingEdit = false;

  const unsubscribe = useStore.subscribe((state, previous) => {
    if (state.bakeResult !== previous.bakeResult) pendingEdit = false;

    const inputChanged = state.input !== previous.input;
    if (!inputChanged && state.autoBake === previous.autoBake) return;

    clearTimeout(timer);
    const cancelledEdit = pendingEdit && !state.autoBake;
    pendingEdit = false;
    if (state.input.trim().length === 0) return;

    if (cancelledEdit && state.steps.length > 0) useStore.setState({ stale: true });

    const { autoBake, view, analyse, runRecipe, runCtf } = state;
    pendingEdit = autoBake && inputChanged;
    timer = setTimeout(() => {
      pendingEdit = false;
      void analyse();
      if (autoBake) void runRecipe();
      if (view === 'ctf') void runCtf();
    }, DEBOUNCE_MS);
  });

  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}

export function useAnalysis() {
  useEffect(() => watchInput(), []);
}
