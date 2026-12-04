import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, CookingPot, Plus, Refrigerator,
} from 'lucide-react';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { localizePantryItem } from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import type { HomePantryCategoryId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/src/components/ui/dialog';
import { PantryAddDialog } from '@/src/components/pantry/PantryAddDialog';
import { PantrySearch } from '@/src/components/pantry/PantrySearch';
import { PantryStockDialog } from '@/src/components/pantry/PantryStockDialog';
import { groupPantryItems, searchPantryItems } from '@/src/lib/pantryCatalog';
import { createRecipeMatcher, getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { getCatalogRestrictions } from '@/src/lib/recipeCatalog';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';

import { PantryStockGroups } from '@/src/components/pantry/PantryStockGroups';
import { UnmatchedPantryStock } from '@/src/components/pantry/UnmatchedPantryStock';

export function PantryPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { language, t } = useSettings();
  const { pantryStock, unmatchedPantryStock, setPantryStock, clearPantry } = useCart();
  const { recipeRestrictions, recipeSubstitutions } = usePlanner();
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState<HomePantryCategoryId[]>([]);
  const [searchCollapsed, setSearchCollapsed] = useState<HomePantryCategoryId[]>([]);
  const [adding, setAdding] = useState(false);
  const [addedCount, setAddedCount] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const emptyActions = useRef<HTMLDivElement>(null);
  const dialogTrigger = useRef<HTMLButtonElement | null>(null);
  const editingItem = editingId ? HOME_PANTRY_ITEMS.find(({ id }) => id === editingId) : undefined;
  const editingStock = editingId ? pantryStock[editingId] : undefined;

  const stocked = useMemo(() => HOME_PANTRY_ITEMS.filter(({ id }) => Object.hasOwn(pantryStock, id)), [pantryStock]);
  const groups = useMemo(() => groupPantryItems(searchPantryItems(searchQuery, stocked), language), [stocked, searchQuery, language]);
  const searching = searchQuery.trim().length > 0;
  const collapsedGroups = searching ? searchCollapsed : collapsed;
  const matchingRecipesCount = useMemo(() => {
    if (!stocked.length) return 0;
    const matchRecipe = createRecipeMatcher(pantryStock, null);
    const restrictions = getCatalogRestrictions(recipeRestrictions, false);
    return PLANNER_RECIPES.filter((recipe) => {
      const compatible = getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], restrictions), restrictions);
      return compatible && matchRecipe(compatible, compatible.baseServings).coverage > 0;
    }).length;
  }, [stocked.length, pantryStock, recipeRestrictions, recipeSubstitutions]);

  function openAdd(trigger: HTMLButtonElement) {
    dialogTrigger.current = trigger;
    setAddedCount(null);
    setAdding(true);
  }

  function restoreFocus() {
    const trigger = dialogTrigger.current;
    (trigger?.isConnected ? trigger : addButton.current)?.focus();
  }

  function remove(id: string) {
    setPantryStock(id, null);
    setAddedCount(null);
    addButton.current?.focus();
  }

  function updateSearch(query: string) {
    setSearchQuery(query);
    setSearchCollapsed([]);
  }

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <header className="flex flex-col justify-between gap-5 border-b border-[#E3EAE4] pb-6 dark:border-[#2A372D] lg:flex-row lg:items-end">
        <div className="min-w-0">
          <button type="button" onClick={() => onNavigate('/')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium text-[#5C695F] hover:text-[#568362] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#A9B8AC] dark:hover:text-[#82B38E]">
            <ArrowLeft className="size-4" aria-hidden="true" />{t('На головну', 'Back to Home')}
          </button>
          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t('Мої продукти вдома', 'My Home Pantry')}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button ref={addButton} type="button" aria-haspopup="dialog" onClick={(event) => openAdd(event.currentTarget)}>
            <Plus className="size-4" aria-hidden="true" />{t('Додати продукти', 'Add ingredients')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => {
            if (stocked.length) onNavigate('/recipes');
            else emptyActions.current?.focus();
          }}>
            <CookingPot className="size-4" aria-hidden="true" />{t('Що можна приготувати?', 'What can I cook?')}
          </Button>
        </div>
      </header>

      {addedCount !== null && <p role="status" className="mt-4 rounded-xl bg-[#EDF4EE] px-4 py-2.5 text-sm font-medium text-[#386342] dark:bg-[#202A22] dark:text-[#9AC9A6]">
        {addedCount ? <>{t('Додано до запасів ·', 'Added to your pantry ·')} {addedCount}</>
          : t('Вибрані продукти вже у запасах.', 'The selected ingredients are already in your pantry.')}
      </p>}

      <UnmatchedPantryStock entries={unmatchedPantryStock} />

      {stocked.length ? (
        <div className="mt-6 space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="w-full sm:max-w-sm">
              <PantrySearch value={searchQuery} onChange={updateSearch}
                label={t('Пошук у моїх запасах', 'Search my pantry')} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-medium tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">{t('У запасах ·', 'In your pantry ·')} {stocked.length}</span>
              <Button type="button" variant="ghost" size="sm" className="px-2" onClick={() => onNavigate('/recipes')}>
                {t('Рецепти', 'Recipes')} ({matchingRecipesCount})
              </Button>
              <Dialog>
                <DialogTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="px-2 text-[#5C695F] dark:text-[#A9B8AC]"
                    onClick={(event) => { dialogTrigger.current = event.currentTarget; }}>
                    {t('Очистити все', 'Clear all')}
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-md space-y-4 p-5 sm:p-6" onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  restoreFocus();
                }}>
                  <DialogTitle className="pr-12">{t('Очистити домашні запаси?', 'Clear your pantry?')}</DialogTitle>
                  <DialogDescription>{t('Усі продукти та їхні кількості будуть видалені з домашніх запасів.', 'All ingredients and their quantities will be removed from your pantry.')}</DialogDescription>
                  <div className="flex flex-wrap justify-end gap-2">
                    <DialogClose asChild><Button type="button" variant="outline" size="sm">{t('Скасувати', 'Cancel')}</Button></DialogClose>
                    <DialogClose asChild><Button type="button" size="sm" onClick={() => {
                      clearPantry();
                      dialogTrigger.current = addButton.current;
                      setAddedCount(null);
                      updateSearch('');
                    }}>{t('Очистити запаси', 'Clear pantry')}</Button></DialogClose>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {groups.length > 0 ? (
            <PantryStockGroups groups={groups} pantryStock={pantryStock} collapsed={collapsedGroups}
              onToggleCategory={(id) => (searching ? setSearchCollapsed : setCollapsed)((previous) =>
                previous.includes(id) ? previous.filter((category) => category !== id) : [...previous, id])}
              onEdit={(id, trigger) => { dialogTrigger.current = trigger; setEditingId(id); }}
              onRemove={remove} />
          ) : <div className="rounded-2xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/40 p-5 dark:border-[#3A4B3E] dark:bg-[#202A22]/60">
            <p role="status" className="text-sm">{t('У ваших запасах нічого не знайдено.', 'No ingredients in your pantry match this search.')}</p>
            <Button type="button" variant="ghost" size="sm" className="mt-1 px-2" onClick={() => updateSearch('')}>
              {t('Очистити пошук', 'Clear search')}
            </Button>
          </div>}
        </div>
      ) : (
        <div ref={emptyActions} tabIndex={-1} className="mt-6 rounded-2xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/40 p-6 text-center outline-none dark:border-[#3A4B3E] dark:bg-[#202A22]/60 sm:p-10">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-[#EDF4EE] text-[#568362] dark:bg-[#29362C] dark:text-[#82B38E]">
            <Refrigerator className="size-6" aria-hidden="true" />
          </span>
          <h2 className="font-serif text-2xl font-semibold">{t('У холодильнику поки порожньо', 'Your pantry is empty')}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {t('У твоїх запасах поки немає продуктів. Додай інгредієнти або переглянь усі рецепти.', 'Your pantry is empty. Add ingredients or browse all recipes.')}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={(event) => openAdd(event.currentTarget)}>
              <Plus className="size-4" aria-hidden="true" />{t('Додати продукти', 'Add ingredients')}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => onNavigate('/recipes')}>
              {t('Переглянути всі рецепти', 'Browse all recipes')}
            </Button>
          </div>
        </div>
      )}

      {adding && <PantryAddDialog onClose={() => setAdding(false)} restoreFocus={restoreFocus} onAdded={(count) => {
        setAdding(false);
        setAddedCount(count);
        updateSearch('');
        setCollapsed([]);
      }} />}
      {editingItem && editingStock && <PantryStockDialog
        key={editingItem.id}
        label={localizePantryItem(editingItem, language).label}
        stock={editingStock}
        onChange={(stock) => setPantryStock(editingItem.id, stock)}
        onRemove={() => {
          dialogTrigger.current = addButton.current;
          setPantryStock(editingItem.id, null);
          setEditingId(null);
        }}
        onClose={() => setEditingId(null)}
        restoreFocus={restoreFocus}
      />}
    </section>
  );
}
