import { create } from 'zustand';
import {
  bake,
  encodeInput,
  hints,
  identify,
  INPUT_ENCODINGS,
  inspect,
  listOperations,
  MAX_AUTO_DEPTH,
  randomId,
  rewrap,
  toChain,
  type BakeResult,
  type Analysis,
  type CtfReport,
  type HashIdentification,
  type Hint,
  type Layer,
  type OperationArg,
  type OperationDef,
  type RecipeStep,
  type RewrapBlocker,
} from '../engine';
import { decodeShare } from '../lib/share';
import {
  deleteRecipe,
  instantiate,
  loadRecipes,
  saveRecipe,
  importRecipes as importRecipesLib,
  exportRecipes as exportRecipesLib,
  normalizeRecipes,
  type SavedRecipe,
  type ImportResult,
} from '../lib/recipes';
import { toText } from '../lib/recipeText';

type Theme = 'light' | 'dark' | 'system';
export type Activity = 'operations' | 'detection' | 'search';

const MOBILE_PANES = ['input', 'recipe', 'output', 'operations'] as const;
export type MobilePane = (typeof MOBILE_PANES)[number];
export type View = 'workspace' | 'ctf';
export type Dialog = 'help' | 'share' | 'library' | 'download' | null;

/** Unapplied JSON edits. Held in memory only, because recipes can carry keys and passwords. */
export interface RecipeDraft {
  text: string;
  /** The recipe, as text, that the edits were started from. */
  base: string;
}

type RewrapPrompt = 'stale' | 'pending' | 'paused';

interface State {
  input: string;
  inputFileName: string | null;
  inputEncoding: string;
  inputEpoch: number;
  steps: RecipeStep[];
  operations: OperationDef[];
  favourites: string[];
  recent: string[];
  expandedFolders: Record<string, boolean>;
  savedRecipes: SavedRecipe[];
  savedRecipesReady: boolean;

  selectedStepUid: string | null;
  breakpoints: string[];
  pausedAt: number | null;

  bakeResult: BakeResult | null;
  autoBake: boolean;
  inputEdit: 'pending' | 'stale' | null;
  baking: boolean;
  stale: boolean;

  analysing: boolean;
  analysisError: string | null;
  root: Layer | null;
  chain: Layer[];
  activeLayerId: string | null;
  identification: HashIdentification | null;
  analysis: Analysis | null;
  decodeDepth: number;
  whyOpen: boolean;
  suggestionDismissed: boolean;

  ctf: CtfReport | null;
  searchTerm: string;
  ctfRunning: boolean;
  ctfError: string | null;

  paneWidths: { operations: number; recipe: number };
  paneHeights: { input: number; recipe: number };
  mobilePane: MobilePane;
  outputMaximised: boolean;
  view: View;
  activity: Activity;
  sidebarOpen: boolean;
  operationSearchFocusRequested: boolean;
  recipeView: 'visual' | 'text';
  recipeDraft: RecipeDraft | null;
  theme: Theme;
  dialog: Dialog;

  setInput: (value: string, encoding?: string, fileName?: string) => void;
  setInputEncoding: (encoding: string) => void;
  moveOutputToInput: (payload: string) => void;
  clearInput: () => void;

  loadOperations: () => Promise<void>;
  restoreFromUrl: () => Promise<void>;
  skippedShareSteps: string[];
  dismissSkippedShareSteps: () => void;

  addStep: (opId: string, atIndex?: number) => void;
  removeStep: (uid: string) => void;
  moveStep: (uid: string, direction: -1 | 1) => void;
  reorderStep: (uid: string, toIndex: number) => void;
  toggleStep: (uid: string) => void;
  toggleBreakpoint: (uid: string) => void;
  selectStep: (uid: string | null) => void;
  focusSearch: (desktop?: boolean) => void;
  updateArg: (uid: string, argName: string, patch: Partial<OperationArg>) => void;
  setSteps: (steps: RecipeStep[]) => void;
  clearRecipe: () => void;
  rewrapRecipe: () => void;
  rewrapBlockers: RewrapBlocker[] | RewrapPrompt | null;
  dismissRewrapBlockers: () => void;
  toggleFavourite: (opId: string) => void;
  setFolderExpanded: (name: string, open: boolean) => void;

  runRecipe: () => Promise<void>;
  stepOnce: () => Promise<void>;
  setAutoBake: (on: boolean) => void;

  analyse: () => Promise<void>;
  applySuggestion: () => void;
  applySteps: (steps: RecipeStep[]) => void;
  dismissSuggestion: () => void;
  setActiveLayer: (id: string) => void;
  toggleWhy: () => void;

  runCtf: () => Promise<void>;
  setSearchTerm: (term: string) => void;
  applyHint: (hint: Hint) => void;
  openLayer: (steps: RecipeStep[]) => void;

  analyseDeeper: () => void;
  saveCurrentRecipe: (name: string, steps?: RecipeStep[]) => boolean;
  loadSavedRecipe: (id: string) => void;
  removeSavedRecipe: (id: string) => boolean;
  importRecipes: (raw: string, operations?: OperationDef[]) => ImportResult;
  exportRecipes: () => string;

  setPaneWidth: (pane: 'operations' | 'recipe', width: number) => void;
  setPaneHeight: (pane: 'input' | 'recipe', height: number) => void;
  setMobilePane: (pane: MobilePane) => void;
  setOutputMaximised: (maximised: boolean) => void;
  setActivity: (activity: Activity) => void;
  setSidebarOpen: (open: boolean) => void;
  setRecipeView: (view: 'visual' | 'text') => void;
  setRecipeDraft: (draft: RecipeDraft | null) => void;
  setTheme: (theme: Theme) => void;
  setDialog: (dialog: Dialog) => void;
}

const THEME_KEY = 'decodebox-theme';
const PANES_KEY = 'decodebox-panes';
const MOBILE_PANE_KEY = 'decodebox-mobile-pane';
const HEIGHTS_KEY = 'decodebox-pane-heights';
const FAVOURITES_KEY = 'decodebox-favourites';
const RECENT_KEY = 'decodebox-recent';
const RECENT_LIMIT = 8;
const EXPANDED_FOLDERS_KEY = 'decodebox-expanded-folders';
const ENCODING_KEY = 'decodebox-input-encoding';
const SEARCH_TERM_KEY = 'decodebox-search-term';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
  }
}

function readMobilePane(): MobilePane {
  const stored = read<unknown>(MOBILE_PANE_KEY, 'input');
  return MOBILE_PANES.find((pane) => pane === stored) ?? 'input';
}

function recentAfterBake(previous: string[], result: BakeResult): string[] {
  if (result.completedOperations.length === 0) return previous;
  const newest = result.completedOperations.slice().reverse();
  const recent = [...new Set([...newest, ...previous])].slice(0, RECENT_LIMIT);
  if (recent.length === previous.length && recent.every((id, i) => id === previous[i])) return previous;
  write(RECENT_KEY, recent);
  return recent;
}

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
  }
  return 'system';
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (theme === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
  }
}

export function selectOutput({ steps, bakeResult, chain, activeLayerId }: State): string {
  if (steps.length > 0) return bakeResult?.output ?? '';
  const layer = chain.find((l) => l.id === activeLayerId) ?? chain[chain.length - 1];
  return layer?.output ?? '';
}

export function viewFor(activity: Activity): View {
  return activity === 'search' ? 'ctf' : 'workspace';
}

function workspaceActivity(current: Activity): Activity {
  return current === 'search' ? 'operations' : current;
}

function encodingFor(payload: string, current: string): string {
  return encodeInput(payload, current) === payload ? current : 'Raw bytes';
}

function newStep(op: OperationDef): RecipeStep {
  return {
    uid: randomId(op.id),
    opId: op.id,
    args: op.args.map((a) => ({ ...a })),
    disabled: false,
  };
}

function rewrapPrompt({ bakeResult, inputEdit, baking, stale, pausedAt }: State): RewrapPrompt | null {
  if (!bakeResult || bakeResult.error) return null;
  if (baking) return 'pending';
  if (inputEdit) return inputEdit;
  if (stale) return 'stale';
  return pausedAt !== null ? 'paused' : null;
}

let bakeToken = 0;

/*
 * Deep enough that ordinary data ends because it has run out rather than
 * because the tool has. The engine caps the whole thing at MAX_AUTO_DEPTH, and
 * "look deeper" walks the rest of the way for the pathological cases.
 */
const DEFAULT_DECODE_DEPTH = 64;

const DEPTH_INCREMENT = 64;

const MAX_DECODE_DEPTH = MAX_AUTO_DEPTH;

let analysisToken = 0;
let ctfToken = 0;

/*
 * What the deeper pass in flight was started on. Opening the Search view
 * starts a pass of its own unless the running one is over the same input.
 */
let ctfStartedOn: { input: string; inputEncoding: string } | null = null;

function ctfRunningOn(state: State): boolean {
  return (
    state.ctfRunning &&
    ctfStartedOn !== null &&
    ctfStartedOn.input === state.input &&
    ctfStartedOn.inputEncoding === state.inputEncoding
  );
}

export const useStore = create<State>((set, get) => ({
  input: '',
  inputFileName: null,
  inputEncoding: read(ENCODING_KEY, 'UTF-8'),
  inputEpoch: 0,
  steps: [],
  operations: [],
  favourites: read<string[]>(FAVOURITES_KEY, []),
  recent: read<string[]>(RECENT_KEY, []),
  expandedFolders: read<Record<string, boolean>>(EXPANDED_FOLDERS_KEY, {}) ?? {},
  savedRecipes: loadRecipes(),
  savedRecipesReady: false,

  selectedStepUid: null,
  breakpoints: [],
  pausedAt: null,

  bakeResult: null,
  autoBake: true,
  inputEdit: null,
  stale: false,
  baking: false,

  analysing: false,
  analysisError: null,
  root: null,
  chain: [],
  activeLayerId: null,
  identification: null,
  analysis: null,
  decodeDepth: DEFAULT_DECODE_DEPTH,
  whyOpen: false,
  suggestionDismissed: false,
  rewrapBlockers: null,
  skippedShareSteps: [],

  ctf: null,
  searchTerm: read(SEARCH_TERM_KEY, ''),
  ctfRunning: false,
  ctfError: null,

  paneWidths: read(PANES_KEY, { operations: 264, recipe: 380 }),
  paneHeights: read(HEIGHTS_KEY, { input: 200, recipe: 116 }),
  mobilePane: readMobilePane(),
  outputMaximised: false,
  activity: read('decodebox-activity', 'operations' as Activity),
  view: viewFor(read('decodebox-activity', 'operations' as Activity)),
  sidebarOpen: read('decodebox-sidebar-open', true),
  operationSearchFocusRequested: false,
  recipeView: 'visual',
  recipeDraft: null,
  theme: readTheme(),
  dialog: null,

  setInput: (value, encoding, fileName) => {
    if (encoding !== undefined && encoding !== get().inputEncoding) {
      set({ inputEncoding: encoding });
      write(ENCODING_KEY, encoding);
    }
    set({
      input: value,
      inputFileName: fileName ?? null,
      inputEpoch: get().inputEpoch + 1,
      suggestionDismissed: false,
      decodeDepth: DEFAULT_DECODE_DEPTH,
    });
    if (!get().autoBake && get().steps.length > 0) set({ stale: true });
    if (value.trim().length === 0) {
      set({
        root: null,
        chain: [],
        activeLayerId: null,
              identification: null,
        analysis: null,
        analysisError: null,
        ctf: null,
        ctfError: null,
        bakeResult: null,
        pausedAt: null,
      });
    }
  },

  moveOutputToInput: (payload) => {
    get().setInput(payload, encodingFor(payload, get().inputEncoding));
  },

  setInputEncoding: (encoding) => {
    if (!INPUT_ENCODINGS.includes(encoding)) return;
    set({ inputEncoding: encoding });
    write(ENCODING_KEY, encoding);
    void get().analyse();
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  clearInput: () =>
    set({
      input: '',
      inputFileName: null,
      inputEpoch: get().inputEpoch + 1,
      decodeDepth: DEFAULT_DECODE_DEPTH,
      root: null,
      chain: [],
      activeLayerId: null,
          identification: null,
      analysis: null,
      analysisError: null,
      ctf: null,
      ctfError: null,
      bakeResult: null,
      pausedAt: null,
      whyOpen: false,
      suggestionDismissed: false,
      stale: false,
    }),

  loadOperations: async () => {
    if (get().savedRecipesReady) return;
    const operations = get().operations.length > 0 ? get().operations : await listOperations();
    if (operations.length === 0) return;
    const savedRecipes = normalizeRecipes(get().savedRecipes, operations);
    set({ operations, savedRecipes, savedRecipesReady: true });
  },

  restoreFromUrl: async () => {
    const hash = location.hash;
    if (!hash.startsWith('#s=')) return;

    await get().loadOperations();
    const shared = await decodeShare(hash, get().operations);
    if (!shared) return;

    set({ steps: shared.steps, skippedShareSteps: shared.skipped });
    if (shared.input !== undefined) {
      set({
        input: shared.input,
        inputEncoding: shared.inputEncoding ?? get().inputEncoding,
        inputFileName: null,
        inputEpoch: get().inputEpoch + 1,
      });
    }
    void get().runRecipe();
  },

  addStep: (opId, atIndex) => {
    const op = get().operations.find((o) => o.id === opId);
    if (!op) return;

    const steps = [...get().steps];
    const added = newStep(op);
    steps.splice(atIndex ?? steps.length, 0, added);
    set({ steps, pausedAt: null, selectedStepUid: added.uid });
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  removeStep: (uid) => {
    set((s) => ({
      steps: s.steps.filter((step) => step.uid !== uid),
      breakpoints: s.breakpoints.filter((id) => id !== uid),
      selectedStepUid: s.selectedStepUid === uid ? null : s.selectedStepUid,
      pausedAt: null,
    }));
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  moveStep: (uid, direction) => {
    const index = get().steps.findIndex((s) => s.uid === uid);
    if (index === -1) return;
    get().reorderStep(uid, index + direction);
  },

  reorderStep: (uid, toIndex) => {
    const steps = [...get().steps];
    const from = steps.findIndex((s) => s.uid === uid);
    if (from === -1) return;

    const target = Math.max(0, Math.min(steps.length - 1, toIndex));
    if (target === from) return;

    const [moved] = steps.splice(from, 1);
    steps.splice(target, 0, moved!);
    set({ steps, pausedAt: null });
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  toggleStep: (uid) => {
    set((s) => ({
      steps: s.steps.map((step) =>
        step.uid === uid ? { ...step, disabled: !step.disabled } : step,
      ),
      pausedAt: null,
    }));
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  toggleBreakpoint: (uid) => {
    set((s) => ({
      breakpoints: s.breakpoints.includes(uid)
        ? s.breakpoints.filter((id) => id !== uid)
        : [...s.breakpoints, uid],
      pausedAt: null,
    }));
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  selectStep: (uid) => set({ selectedStepUid: uid }),

  focusSearch: (desktop = typeof window.matchMedia !== 'function' ||
    window.matchMedia('(min-width: 768px)').matches) => {
    // The Search view replaces the entire workspace, including mobile panes.
    if (desktop || get().view === 'ctf') get().setActivity('operations');
    if (desktop) get().setSidebarOpen(true);
    else get().setMobilePane('operations');

    set({ operationSearchFocusRequested: true });
  },

  updateArg: (uid, argName, patch) => {
    set((s) => ({
      steps: s.steps.map((step) => {
        if (step.uid !== uid) return step;
        const args = step.args.map((a) => {
          if (a.name !== argName) return a;
          if (a.removedFromShare && patch.value !== undefined && patch.value !== a.value) {
            const op = s.operations.find((o) => o.id === step.opId);
            const hint = op?.args.find((arg) => arg.name === argName)?.hint;
            return { ...a, ...patch, removedFromShare: false, hint };
          }
          return { ...a, ...patch };
        });
        return { ...step, args };
      }),
    }));
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  setSteps: (steps) => {
    const kept = new Set(steps.map((step) => step.uid));
    set((state) => ({
      steps,
      skippedShareSteps: [],
      pausedAt: null,
      breakpoints: state.breakpoints.filter((uid) => kept.has(uid)),
      selectedStepUid: state.selectedStepUid && kept.has(state.selectedStepUid) ? state.selectedStepUid : null,
    }));
    if (get().autoBake) void get().runRecipe();
    else set({ stale: steps.length > 0 });
  },

  clearRecipe: () => {
    set({
      steps: [],
      skippedShareSteps: [],
      bakeResult: null,
      stale: false,
      breakpoints: [],
      selectedStepUid: null,
      pausedAt: null,
      suggestionDismissed: false,
    });
  },

  rewrapRecipe: () => {
    const { steps, bakeResult, operations, input } = get();
    if (steps.length === 0) return;

    const result = rewrap(steps, operations, () =>
      randomId('rewrap'),
    );
    if (!result.ok) {
      set({ rewrapBlockers: result.blockers });
      return;
    }

    const prompt = rewrapPrompt(get());
    if (prompt) {
      set({ rewrapBlockers: prompt });
      return;
    }

    const payload = bakeResult && !bakeResult.error ? bakeResult.output : input;
    const encoding = encodingFor(payload, get().inputEncoding);
    if (encoding !== get().inputEncoding) {
      write(ENCODING_KEY, encoding);
    }

    set({
      input: payload,
      inputFileName: payload === input ? get().inputFileName : null,
      inputEpoch: get().inputEpoch + 1,
      inputEncoding: encoding,
      steps: result.steps,
      skippedShareSteps: [],
      rewrapBlockers: null,
      bakeResult: null,
      breakpoints: [],
      selectedStepUid: null,
      pausedAt: null,
      analysis: null,
      activeLayerId: null,
      suggestionDismissed: true,
    });
    if (get().autoBake) void get().runRecipe();
    else set({ stale: true });
  },

  dismissRewrapBlockers: () => set({ rewrapBlockers: null }),
  dismissSkippedShareSteps: () => set({ skippedShareSteps: [] }),

  toggleFavourite: (opId) => {
    const favourites = get().favourites.includes(opId)
      ? get().favourites.filter((id) => id !== opId)
      : [...get().favourites, opId];
    set({ favourites });
    write(FAVOURITES_KEY, favourites);
  },

  setFolderExpanded: (name, open) => {
    const expandedFolders = { ...get().expandedFolders, [name]: open };
    set({ expandedFolders });
    write(EXPANDED_FOLDERS_KEY, expandedFolders);
  },

  runRecipe: async () => {
    const { input, inputEncoding, steps, breakpoints } = get();
    if (steps.length === 0) {
      set({ bakeResult: null, baking: false, stale: false, pausedAt: null });
      return;
    }

    const stop = steps.findIndex((s) => !s.disabled && breakpoints.includes(s.uid));
    const limit = stop === -1 ? steps.length : stop;

    const token = ++bakeToken;
    set({ baking: true, inputEdit: null });
    try {
      const result = await bake(encodeInput(input, inputEncoding), {
        id: 'workspace',
        name: 'Recipe',
        steps: steps.slice(0, limit),
      });
      if (token !== bakeToken) return;

      set({
        bakeResult: result,
        recent: recentAfterBake(get().recent, result),
        baking: false,
        stale: false,
        pausedAt: stop === -1 ? null : stop,
      });
    } catch (error) {
      if (token !== bakeToken) return;
      set({
        baking: false,
        bakeResult: {
          output: '',
          outputType: 'text',
          byteLength: 0,
          durationMs: 0,
          completedOperations: [],
          error: {
            stepIndex: 0,
            message: error instanceof Error ? error.message : 'Recipe execution failed.',
          },
        },
      });
    }
  },

  stepOnce: async () => {
    const { input, inputEncoding, steps, pausedAt } = get();
    if (pausedAt === null || pausedAt >= steps.length) return;

    const next = pausedAt + 1;
    const token = ++bakeToken;
    set({ baking: true, inputEdit: null });
    try {
      const result = await bake(encodeInput(input, inputEncoding), {
        id: 'workspace',
        name: 'Recipe',
        steps: steps.slice(0, next),
      });
      if (token !== bakeToken) return;

      set({
        bakeResult: result,
        recent: recentAfterBake(get().recent, result),
        baking: false,
        stale: false,
        pausedAt: next >= steps.length ? null : next,
      });
    } catch (error) {
      if (token !== bakeToken) return;
      set({
        baking: false,
        bakeResult: {
          output: '',
          outputType: 'text',
          byteLength: 0,
          durationMs: 0,
          completedOperations: [],
          error: {
            stepIndex: 0,
            message: error instanceof Error ? error.message : 'Recipe execution failed.',
          },
        },
      });
    }
  },

  setAutoBake: (on) => {
    set((s) => ({ autoBake: on, inputEdit: null, stale: s.stale || (!on && s.inputEdit !== null) }));
    if (on) void get().runRecipe();
  },

  analyse: async () => {
    const { input, inputEncoding } = get();
    if (input.trim().length === 0) return;
    const bytes = encodeInput(input, inputEncoding);

    const token = ++analysisToken;
    set({ analysing: true, analysisError: null });

    /*
     * One call, not three. Unwrapping and mapping used to be started together
     * and derived the same chain twice from the same bytes, so on a large
     * deeply wrapped input each one's time budget was spent by the other and
     * both stopped a few layers in. The third call, `detect`, was answering a
     * question nothing on screen asked.
     */
    try {
      const { root, analysis: report } = await inspect(bytes, {
        decode: { maxDepth: get().decodeDepth },
      });
      if (token !== analysisToken) return;

      const identification = await identify(bytes);
      if (token !== analysisToken) return;
      const chain = toChain(root);

      set({
        root,
        chain,
        identification,
        analysis: report,
        activeLayerId: chain[chain.length - 1]?.id ?? root.id,
        analysing: false,
        analysisError: null,
      });
    } catch (error) {
      if (token !== analysisToken) return;
      set({
        root: null,
        chain: [],
        activeLayerId: null,
        identification: null,
        analysis: null,
        analysing: false,
        analysisError: error instanceof Error ? error.message : 'Analysis failed.',
      });
    }
  },

  analyseDeeper: () => {
    const next = Math.min(get().decodeDepth + DEPTH_INCREMENT, MAX_DECODE_DEPTH);
    if (next === get().decodeDepth) return;
    set({ decodeDepth: next });
    void get().analyse();
  },

  applySuggestion: () => {
    const last = get().chain[get().chain.length - 1];
    if (last) get().applySteps(last.steps);
  },

  applySteps: (steps) => {
    if (steps.length === 0) return;

    set({
      skippedShareSteps: [],
      steps: steps.map((s) => ({
        ...s,
        uid: randomId(s.opId),
        args: s.args.map((a) => ({ ...a })),
      })),
      breakpoints: [],
      pausedAt: null,
    });
    void get().runRecipe();
  },

  runCtf: async () => {
    const { input, inputEncoding, searchTerm } = get();
    if (input.trim().length === 0) {
      set({ ctf: null, ctfRunning: false });
      return;
    }

    const token = ++ctfToken;
    ctfStartedOn = { input, inputEncoding };
    set({ ctfRunning: true, ctfError: null });
    try {
      const report = await hints(encodeInput(input, inputEncoding), { format: searchTerm });
      if (token !== ctfToken) return;

      ctfStartedOn = null;
      // Unwrapped from an input that has since been replaced, so it describes nothing on screen.
      if (get().input !== input || get().inputEncoding !== inputEncoding) {
        set({ ctfRunning: false });
        return;
      }
      set({ ctf: report, ctfRunning: false, ctfError: null });
    } catch (error) {
      if (token !== ctfToken) return;
      ctfStartedOn = null;
      if (get().input !== input || get().inputEncoding !== inputEncoding) {
        set({ ctfRunning: false });
        return;
      }
      set({
        ctf: null,
        ctfRunning: false,
        ctfError: error instanceof Error ? error.message : 'CTF scan failed.',
      });
    }
  },

  /*
   * Typing does not start a search of its own.
   *
   * It used to: every keystroke re-ran the whole pass, and that pass unwraps
   * the input from scratch. On a large file that meant a full decode of every
   * layer per character typed. The hits across already-decoded layers update
   * as you type because they are a scan of what is already in memory; the
   * deeper pass waits for the button.
   */
  setSearchTerm: (term) => {
    set({ searchTerm: term });
    write(SEARCH_TERM_KEY, term);
  },

  applyHint: (hint) => {
    if (hint.steps.length === 0) return;
    set({
      skippedShareSteps: [],
      steps: hint.steps.map((s) => ({
        ...s,
        uid: randomId(s.opId),
        args: s.args.map((a) => ({ ...a })),
      })),
      breakpoints: [],
      pausedAt: null,
      activity: workspaceActivity(get().activity),
      view: 'workspace',
    });
    void get().runRecipe();
  },

  openLayer: (steps) => {
    if (steps.length === 0) return;
    set({
      skippedShareSteps: [],
      steps: steps.map((step) => ({
        ...step,
        uid: randomId(step.opId),
        args: step.args.map((a) => ({ ...a })),
      })),
      breakpoints: [],
      pausedAt: null,
      activity: workspaceActivity(get().activity),
      view: 'workspace',
    });
    void get().runRecipe();
  },

  dismissSuggestion: () => set({ suggestionDismissed: true }),
  setActiveLayer: (id) => set({ activeLayerId: id }),
  toggleWhy: () => set((s) => ({ whyOpen: !s.whyOpen })),

  saveCurrentRecipe: (name, steps) => {
    const result = saveRecipe(name, steps ?? get().steps);
    if (!result.ok) return false;
    set({ savedRecipes: result.recipes });
    return true;
  },

  loadSavedRecipe: (id) => {
    if (!get().savedRecipesReady || get().operations.length === 0) return;
    const recipe = get().savedRecipes.find((r) => r.id === id);
    if (!recipe) return;
    set({ steps: instantiate(recipe), skippedShareSteps: [], breakpoints: [], pausedAt: null, dialog: null });
    void get().runRecipe();
  },

  removeSavedRecipe: (id) => {
    const result = deleteRecipe(id);
    if (!result.ok) return false;
    set({ savedRecipes: result.recipes });
    return true;
  },

  importRecipes: (raw, operations) => {
    const result = importRecipesLib(raw, operations ?? get().operations);
    if (!result.error) set({ savedRecipes: loadRecipes() });
    return result;
  },

  exportRecipes: () => exportRecipesLib(get().savedRecipes),

  setPaneHeight: (pane, height) => {
    const paneHeights = { ...get().paneHeights, [pane]: height };
    set({ paneHeights });
    write(HEIGHTS_KEY, paneHeights);
  },

  setPaneWidth: (pane, width) => {
    const paneWidths = { ...get().paneWidths, [pane]: width };
    set({ paneWidths });
    write(PANES_KEY, paneWidths);
  },

  setMobilePane: (pane) => {
    set({ mobilePane: pane });
    write(MOBILE_PANE_KEY, pane);
  },
  setOutputMaximised: (maximised) => set({ outputMaximised: maximised }),

  setActivity: (activity) => {
    const view = viewFor(activity);
    set({ activity, view });
    write('decodebox-activity', activity);

    if (view === 'ctf' && !ctfRunningOn(get())) void get().runCtf();
  },

  setSidebarOpen: (open) => {
    set({ sidebarOpen: open });
    write('decodebox-sidebar-open', open);
  },
  setRecipeView: (view) => set({ recipeView: view }),
  setRecipeDraft: (draft) => set({ recipeDraft: draft }),

  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },

  setDialog: (dialog) => set({ dialog }),
}));

/*
 * A run belongs to the input and the steps it started on. When either changes
 * (the input, its encoding, or the recipe's steps), whatever is still running
 * is for something else: it must not put its output back, and it must not
 * leave `baking` set because it returns before the cleanup a finished run does.
 *
 * Watching the values, not the setters, covers every way they can change
 * (typing, Clear, a new encoding, moving the output to the input, re-wrapping,
 * applying or loading a recipe) and leaves a run alone when they are set to
 * what they already were. A change is noticed here, not when the next run
 * starts, so a run cannot finish inside the auto-run delay and slip in.
 *
 * Keep successful output available for the stale preview. A failure belongs
 * to the old input and step order, so its index must not mark a different step.
 */
function runsInvalidatedBy(state: State, previous: State): boolean {
  return (
    state.steps !== previous.steps ||
    state.input !== previous.input ||
    state.inputEncoding !== previous.inputEncoding
  );
}

useStore.subscribe((state, previous) => {
  const inputChanged =
    state.input !== previous.input || state.inputEncoding !== previous.inputEncoding;
  if (inputChanged) {
    analysisToken += 1;
    ctfToken += 1;
    ctfStartedOn = null;
  }

  if (typeof state.rewrapBlockers === 'string') {
    const prompt = rewrapPrompt(state);
    if (prompt !== state.rewrapBlockers) useStore.setState({ rewrapBlockers: prompt });
  }

  if (!runsInvalidatedBy(state, previous)) return;
  bakeToken += 1;

  const empty = state.steps !== previous.steps && state.steps.length === 0;
  const previousFailure = state.bakeResult === previous.bakeResult && state.bakeResult?.error;
  // A draft that now matches the recipe has nothing left to apply.
  const settled =
    state.recipeDraft !== null && state.recipeDraft.text === toText(state.steps, state.operations);
  useStore.setState({
    baking: false,
    inputEdit: inputChanged && state.autoBake && state.steps.length > 0 && state.input.trim()
      ? state.inputEdit ?? 'stale'
      : null,
    ...(inputChanged
      ? { analysing: false, ctfRunning: false, analysisError: null, ctfError: null }
      : {}),
    ...(empty || previousFailure ? { bakeResult: null, pausedAt: null } : {}),
    ...(empty ? { stale: false } : {}),
    ...(state.steps !== previous.steps ? { rewrapBlockers: null } : {}),
    ...(settled ? { recipeDraft: null } : {}),
  });
});

applyTheme(readTheme());
