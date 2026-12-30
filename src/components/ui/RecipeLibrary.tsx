import { useId, useMemo, useRef, useState } from 'react';
import { Download, Trash2, Upload } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';
import { inspectRecipe } from '../../lib/recipeInspection';
import { Button, IconButton } from './primitives';
import { Dialog } from './Dialog';

export function RecipeLibrary() {
  const steps = useStore((s) => s.steps);
  const chain = useStore((s) => s.chain);
  const saved = useStore((s) => s.savedRecipes);
  const operations = useStore((s) => s.operations);
  const savedRecipesReady = useStore((s) => s.savedRecipesReady);
  const saveCurrentRecipe = useStore((s) => s.saveCurrentRecipe);
  const loadSavedRecipe = useStore((s) => s.loadSavedRecipe);
  const removeSavedRecipe = useStore((s) => s.removeSavedRecipe);
  const importRecipes = useStore((s) => s.importRecipes);
  const exportRecipes = useStore((s) => s.exportRecipes);
  const setDialog = useStore((s) => s.setDialog);

  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const detailsId = useId();
  const action = steps.length ? t.library.compare : t.library.preview;
  const [message, setMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const catalogue = useMemo(
    () => new Map(operations.map((o) => [o.id, o])),
    [operations],
  );

  const describe = (opIds: string[]) =>
    opIds.map((id) => catalogue.get(id)?.name ?? t.library.unavailable).join(' → ');

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (normalizedQuery === '') return saved;
    return saved.filter((recipe) => {
      if (recipe.name.toLowerCase().includes(normalizedQuery)) return true;
      return recipe.steps.some((step) => {
        if (step.opId.toLowerCase().includes(normalizedQuery)) return true;
        const opName = catalogue.get(step.opId)?.name;
        return opName ? opName.toLowerCase().includes(normalizedQuery) : false;
      });
    });
  }, [normalizedQuery, catalogue, saved]);

  const detected = chain.length > 1 ? (chain[chain.length - 1]?.steps ?? []) : [];
  const usingDetected = steps.length === 0 && detected.length > 0;
  const toSave = steps.length > 0 ? steps : detected;

  const save = () => {
    if (toSave.length === 0) return;
    if (!saveCurrentRecipe(name, toSave)) {
      setMessage('Could not save recipe to browser storage.');
      return;
    }
    setExpanded(null);
    setMessage('');
    setName('');
  };

  const onExport = () => {
    const blob = new Blob([exportRecipes()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'decodebox-recipes.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (file: File) => {
    if (file.size > 1_000_000) {
      setMessage('File is too large.');
      return;
    }
    try {
      const text = await file.text();
      const result = importRecipes(text);
      setMessage(result.error ?? `Imported ${result.imported}, skipped ${result.skipped}.`);
    } catch {
      setMessage('Could not read file.');
    }
  };

  return (
    <Dialog
      title={t.library.title}
      subtitle={t.library.subtitle}
      closeLabel={t.common.close}
      onClose={() => setDialog(null)}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.library.namePlaceholder}
          aria-label={t.library.namePlaceholder}
          maxLength={80}
          className="min-w-0 flex-1 rounded-control border border-line bg-surface-2 px-2.5 py-1.5 text-xs2 outline-hidden transition-colors duration-150 focus:border-accent-line"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={toSave.length === 0}
          title={usingDetected ? t.library.saveDetected(describe(toSave.map((x) => x.opId))) : undefined}
        >
          {t.library.save}
        </Button>
      </form>

      <div className="mt-3 flex gap-2">
        <Button type="button" onClick={onExport} disabled={saved.length === 0}>
          <Download size={12} aria-hidden="true" />
          {t.library.exportRecipes}
        </Button>
        <Button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={!savedRecipesReady}
        >
          <Upload size={12} aria-hidden="true" />
          {t.library.importRecipes}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void onImport(file);
            e.target.value = '';
          }}
        />
      </div>

      {message && <p className="mt-2 text-micro text-faint">{message}</p>}

      {usingDetected && (
        <p className="mt-2 text-micro text-faint">
          {t.library.detectedNote}{' '}
          <span className="font-mono text-muted">{describe(toSave.map((x) => x.opId))}</span>
        </p>
      )}

      {toSave.length === 0 && (
        <p className="mt-2 text-micro text-faint">{t.library.nothingToSave}</p>
      )}

      <div className="mt-4">
        <h3 className="mb-2 font-mono text-micro uppercase tracking-wider text-faint">
          {t.library.saved} {saved.length > 0 && <span>({saved.length})</span>}
        </h3>

        {saved.length === 0 ? (
          <p className="rounded-control border border-dashed border-line px-3 py-5 text-center text-micro text-faint">
            {t.library.empty}
          </p>
        ) : (
          <>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setExpanded(null);
              }}
              placeholder={t.library.searchPlaceholder}
              aria-label={t.library.searchPlaceholder}
              className="mb-2 w-full rounded-control border border-line bg-surface-2 px-2.5 py-1.5 text-xs2 outline-hidden transition-colors duration-150 focus:border-accent-line"
            />
            {filtered.length === 0 ? (
              <p className="rounded-control border border-dashed border-line px-3 py-5 text-center text-micro text-faint">
                {t.library.noMatches}
              </p>
            ) : (
              <ul className="max-h-64 space-y-1 overflow-y-auto [contain:inline-size]">
                {filtered.map((recipe) => (
                  <li key={recipe.id}>
                    <div className="group flex items-center gap-1 rounded-control border border-line transition-colors duration-150 hover:border-accent-line">
                      <button
                        type="button"
                        onClick={() => loadSavedRecipe(recipe.id)}
                        disabled={!savedRecipesReady}
                        className="min-w-0 flex-1 px-2.5 py-1.5 text-start"
                      >
                        <span className="block truncate text-xs2">{recipe.name}</span>
                        <span className="block truncate font-mono text-[10px] text-faint">
                          {describe(recipe.steps.map((s) => s.opId))}
                        </span>
                      </button>
                      <Button
                        disabled={!savedRecipesReady}
                        aria-label={`${action} ${recipe.name}`}
                        aria-expanded={expanded === recipe.id}
                        aria-controls={expanded === recipe.id ? detailsId : undefined}
                        onClick={() => setExpanded(expanded === recipe.id ? null : recipe.id)}
                      >
                        {action}
                      </Button>
                      <IconButton
                        label={t.library.remove(recipe.name)}
                        onClick={() => {
                          if (removeSavedRecipe(recipe.id)) {
                            if (expanded === recipe.id) setExpanded(null);
                            setMessage('');
                          } else {
                            setMessage('Could not delete recipe from browser storage.');
                          }
                        }}
                        className="h-7 w-7 shrink-0"
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </IconButton>
                    </div>
                    {expanded === recipe.id && (
                      <div
                        id={detailsId}
                        dir="ltr"
                        className="space-y-1 rounded-control bg-surface-2 p-2 text-xs2 wrap-anywhere"
                      >
                        {inspectRecipe(steps, recipe.steps, catalogue).map((line, i) => (
                          <p key={i} className="first:font-semibold">{line}</p>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <p className="mt-3 text-micro text-faint">{t.library.storageNote}</p>
    </Dialog>
  );
}
