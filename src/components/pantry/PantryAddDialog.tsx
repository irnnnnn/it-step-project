import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { getIngredient } from '@/src/data/ingredients';
import { isPantryUnit, PANTRY_UNITS, pantryUnitOptions, parsePantryQuantity, UNKNOWN_PANTRY_STOCK, type PantryStock, type PantryUnit } from '@/src/data/pantryStock';
import { localizePantryItem } from '@/src/data/translations';
import { getPantryAddSuggestions, groupPantryItems, searchPantryItems } from '@/src/lib/pantryCatalog';
import type { HomePantryItem } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { PantrySearch } from '@/src/components/pantry/PantrySearch';

export function PantryAddDialog({ onClose, onAdded, restoreFocus }: {
  onClose: () => void;
  onAdded: (count: number) => void;
  restoreFocus: () => void;
}) {
  const { language, t } = useSettings();
  const { pantryStock, recentPantryIds, pantryAddCounts, cookingHistory, addPantryItems } = useCart();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [amounts, setAmounts] = useState<Record<string, { input: string; unit: PantryUnit }>>({});
  const [expanded, setExpanded] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const searching = query.trim().length > 0;
  const suggestions = useMemo(() => {
    const usage = { ...pantryAddCounts };
    for (const { reversed, deductions } of cookingHistory) {
      if (reversed) continue;
      for (const id of new Set(deductions.map(({ pantryId }) => pantryId))) usage[id] = (usage[id] ?? 0) + 1;
    }
    return getPantryAddSuggestions(recentPantryIds, usage);
  }, [recentPantryIds, pantryAddCounts, cookingHistory]);
  const results = useMemo(() => searching ? searchPantryItems(query) : [], [query, searching]);
  const groups = useMemo(() => groupPantryItems(searching ? results : suggestions.remaining, language), [searching, results, suggestions, language]);
  const availableSelection = selected.filter((id) => !Object.hasOwn(pantryStock, id));

  const invalid = availableSelection.some((id) => amounts[id]?.input.trim() && parsePantryQuantity(amounts[id].input, amounts[id].unit) === null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || invalid || !availableSelection.length) return;
    setPending(true);
    setError(false);
    const items = Object.fromEntries(availableSelection.map((id): [string, PantryStock] => {
      const draft = amounts[id];
      const quantity = draft ? parsePantryQuantity(draft.input, draft.unit) : null;
      return [id, draft && quantity !== null ? { quantity, unit: draft.unit } : UNKNOWN_PANTRY_STOCK];
    }));
    try { onAdded(await addPantryItems(items)); }
    catch { setError(true); }
    finally { setPending(false); }
  }

  function itemOptions(items: readonly HomePantryItem[]) {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map(({ id, label }) => {
          const stocked = Object.hasOwn(pantryStock, id);
          return (
            <label key={id} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-[#E3EAE4] px-2.5 py-2 text-sm has-checked:border-[#568362] has-checked:bg-[#EDF4EE] has-disabled:cursor-default has-disabled:opacity-65 dark:border-[#3A4B3E] dark:has-checked:border-[#82B38E] dark:has-checked:bg-[#202A22]">
              <input type="checkbox" disabled={stocked || pending} checked={stocked || selected.includes(id)}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((previous) => checked ? [...previous, id] : previous.filter((value) => value !== id));
                }} className="size-4 shrink-0 cursor-pointer accent-[#568362]" />
              <span className="min-w-0 break-words leading-snug">
                {label}
                {stocked && <span className="mt-0.5 block text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('У запасах', 'In your pantry')}</span>}
              </span>
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="h-[min(44rem,90dvh)] max-h-[calc(100dvh-1rem)] max-w-3xl max-sm:h-[calc(100dvh-1rem)] max-sm:w-[calc(100%-1rem)]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (window.matchMedia('(pointer: coarse)').matches) heading.current?.focus();
          else searchInput.current?.focus();
        }}
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
        <form onSubmit={(event) => { void submit(event); }} onKeyDown={(event) => {
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'search') event.preventDefault();
        }} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 space-y-3 border-b border-[#E3EAE4] px-4 pb-3 pt-5 dark:border-[#2A372D] sm:px-6">
            <div className="space-y-1 pr-12">
              <DialogTitle ref={heading} tabIndex={-1}>{t('Додати продукти', 'Add ingredients')}</DialogTitle>
              <DialogDescription>{t('Виберіть кілька продуктів. Кількість можна вказати пізніше.', 'Select one or more ingredients. You can enter amounts later.')}</DialogDescription>
            </div>
            <PantrySearch value={query} onChange={setQuery} inputRef={searchInput} label={t('Пошук у каталозі продуктів', 'Search ingredient catalog')} />
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
            {!searching && suggestions.recent.length > 0 && <section className="space-y-2" aria-labelledby="recent-pantry-heading">
              <h3 id="recent-pantry-heading" className="font-serif text-lg font-semibold">{t('Нещодавно додані', 'Recently added')}</h3>
              {itemOptions(suggestions.recent.map((item) => localizePantryItem(item, language)))}
            </section>}
            {!searching && suggestions.frequent.length > 0 && <section className="space-y-2" aria-labelledby="frequent-pantry-heading">
              <h3 id="frequent-pantry-heading" className="font-serif text-lg font-semibold">{t('Часто використовувані', 'Frequently used')}</h3>
              {itemOptions(suggestions.frequent.map((item) => localizePantryItem(item, language)))}
            </section>}
            {!searching && suggestions.common.length > 0 && <section className="space-y-2" aria-labelledby="common-pantry-heading">
              <h3 id="common-pantry-heading" className="font-serif text-lg font-semibold">{t('Поширені продукти', 'Common ingredients')}</h3>
              {itemOptions(suggestions.common.map((item) => localizePantryItem(item, language)))}
            </section>}
            {groups.length > 0 && <section className="space-y-2" aria-label={searching ? t('Результати пошуку', 'Search results') : t('Інші продукти', 'Other ingredients')}>
              {searching ? <p role="status" className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {t('Знайдено ·', 'Matches ·')} {results.length}
              </p> : <h3 className="font-serif text-lg font-semibold">{t('Інші продукти', 'Other ingredients')}</h3>}
              {groups.map(({ id, label, items }) => {
                const open = searching || expanded.includes(id);
                return (
                  <div key={id} className="rounded-xl border border-[#E3EAE4] dark:border-[#2A372D]">
                    {searching ? <h3 className="min-h-10 px-3 py-2.5 text-sm font-semibold">{label}</h3> : (
                    <button type="button" aria-expanded={open} aria-controls={`pantry-picker-${id}`}
                      className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] enabled:cursor-pointer enabled:hover:bg-[#EDF4EE] dark:enabled:hover:bg-[#202A22]"
                      onClick={() => setExpanded((previous) => open ? previous.filter((value) => value !== id) : [...previous, id])}>
                      <span className="min-w-0 flex-1">{label}</span><span className="text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">{items.length}</span>
                      <ChevronDown aria-hidden="true" className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
                    </button>
                    )}
                    <div id={`pantry-picker-${id}`} hidden={!open} className="border-t border-[#E3EAE4] p-2 dark:border-[#2A372D]">
                      {open && itemOptions(items)}
                    </div>
                  </div>
                );
              })}
            </section>}
            {searching && results.length === 0 && <p role="status" className="rounded-xl bg-[#EDF4EE] p-4 text-sm dark:bg-[#202A22]">
              {t('Продуктів не знайдено. Спробуйте іншу назву.', 'No ingredients found. Try another name.')}
            </p>}
          </div>
          <div className="shrink-0 space-y-2 border-t border-[#E3EAE4] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-[#2A372D] sm:px-6">
            {!!availableSelection.length && (
              <details className="rounded-lg border border-[#E3EAE4] px-3 dark:border-[#2A372D]">
                <summary className="cursor-pointer py-2 text-sm font-medium">
                  {t('Вказати кількість (необов’язково)', 'Enter quantities (optional)')}
                </summary>
                <div className="max-h-[28dvh] space-y-2 overflow-y-auto overscroll-contain pb-2">
                  {availableSelection.map((id) => {
                    const ingredient = getIngredient(id)!;
                    const label = localizePantryItem(ingredient, language).label;
                    const units = pantryUnitOptions(ingredient.measurementUnits);
                    const draft = amounts[id] ?? { input: '', unit: units[0] };
                    return (
                      <div key={id} className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 break-words text-sm">{label}</span>
                        <input type="text" inputMode="decimal" placeholder="—" value={draft.input}
                          aria-label={t(`Кількість · ${label}`, `Quantity · ${label}`)}
                          aria-invalid={Boolean(draft.input.trim()) && parsePantryQuantity(draft.input, draft.unit) === null}
                          onChange={(event) => setAmounts({ ...amounts, [id]: { ...draft, input: event.target.value } })}
                          className="h-10 w-19 rounded-lg border border-[#D2DDD4] bg-transparent px-2 text-base tabular-nums dark:border-[#3A4B3E]" />
                        <select value={draft.unit} aria-label={t(`Одиниця · ${label}`, `Unit · ${label}`)}
                          onChange={(event) => {
                            const unit = event.target.value;
                            if (isPantryUnit(unit)) setAmounts({ ...amounts, [id]: { ...draft, unit } });
                          }}
                          className="h-10 rounded-lg border border-[#D2DDD4] bg-[#FDFCFA] px-2 text-sm dark:border-[#3A4B3E] dark:bg-[#181F1A]">
                          {units.map((unit) => <option key={unit} value={unit}>{PANTRY_UNITS[unit][language]}</option>)}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
            {invalid && <p role="status" className="text-sm">{t('Введіть число більше за нуль або залиште поле порожнім.', 'Enter a number greater than zero or leave the field blank.')}</p>}
            {error && <p role="alert" className="text-sm">{t('Не вдалося додати продукти. Спробуйте ще раз.', 'Could not add ingredients. Please try again.')}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span role="status" className="text-sm tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">{t('Вибрано ·', 'Selected ·')} {availableSelection.length}</span>
              <Button type="submit" size="sm" disabled={pending || invalid || availableSelection.length === 0}>
                <Plus className="size-4" aria-hidden="true" />{t('Додати вибране', 'Add selected')}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
