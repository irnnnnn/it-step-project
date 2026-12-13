import { useMemo, useState } from 'react';
import { ArrowRight, BookMarked, CalendarPlus, ChefHat, Clock, Folder, Heart, History, Plus, Search, StickyNote } from 'lucide-react';
import { useCookbook } from '@/src/context/CookbookContext';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeRecipe } from '@/src/data/translations';
import { getSavedRecipeIds } from '@/src/lib/cookbook';
import { getResolvedMenuSelections, resolveMenuEntries, getMenuSlots, getRecipeMenuDraft, type MenuEntryDraft } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';
import { getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import { getRecipeSearchFields, getRecipeSearchIndex, normalizeRecipeSearch, prepareRecipeQuery, rankRecipeSearch } from '@/src/lib/recipeSearch';
import { cn } from '@/src/lib/utils';
import type { AppRoute } from '@/src/types/navigation';
import { FoodImage } from '@/src/components/common/FoodImage';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { CookbookCollectionDialog, type CollectionDialogTarget } from '@/src/components/recipes/CookbookCollectionDialog';
import { useStoredUserState } from '@/src/context/useStoredUserState';
import { assistantRecipesSchema } from '@/src/lib/assistant/storage';
import { GeneratedRecipeCard } from '@/src/components/assistant/GeneratedRecipe';
import { CookingHistory } from '@/src/components/recipes/CookingHistory';
import { RecipeCard } from '@/src/components/recipes/RecipeCard';
import { RecipeNoteField } from '@/src/components/recipes/RecipeNoteField';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

type CookbookView = 'all' | 'favorites' | 'history' | 'ai' | { collectionId: string };

const catalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
const searchFields = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, getRecipeSearchFields(recipe)]));

export function CookbookPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { cookbook } = useCookbook();
  const [{ recipes: aiRecipes }, updateAiRecipes] = useStoredUserState(assistantRecipesSchema);
  const { language, t } = useSettings();
  const { recipeRestrictions, recipeSubstitutions, menuEntries, selectedMeals, selectedDays, plannedServings, weeklyBudget, saveMenuEntry } = usePlanner();
  const { selectedStore, setSelectedStoreId, planningPantryStock, datedPlanningPantry, budgetBasket, cookingHistory, preparedMenuBatches } = useCart();
  const [view, setView] = useState<CookbookView>('all');
  const [search, setSearch] = useState('');
  const [collectionDialog, setCollectionDialog] = useState<CollectionDialogTarget | null>(null);
  const [openRecipe, setOpenRecipe] = useState<PlannerRecipe | null>(null);
  const [noteRecipe, setNoteRecipe] = useState<PlannerRecipe | null>(null);
  const [menuDraft, setMenuDraft] = useState<MenuEntryDraft | null>(null);
  const [scheduledTitle, setScheduledTitle] = useState('');

  const { collections } = cookbook;
  const activeCollection = typeof view === 'object' ? collections.find(({ id }) => id === view.collectionId) : undefined;
  const activeView = activeCollection ? view : typeof view === 'string' ? view : 'all';
  const savedIds = [...getSavedRecipeIds(cookbook)].filter((id) => catalog.has(id));
  const favoriteIds = cookbook.favoriteIds.filter((id) => catalog.has(id));
  const visibleIds = activeCollection?.recipeIds.filter((id) => catalog.has(id))
    ?? (activeView === 'favorites' ? favoriteIds : savedIds);
  const query = normalizeRecipeSearch(search);
  const wordQuery = prepareRecipeQuery(search);
  const recipes = visibleIds.flatMap((id) => {
    const recipe = catalog.get(id);
    if (!recipe) return [];
    if (!query || searchFields.get(id)?.some((field) => field.includes(query)) || rankRecipeSearch(getRecipeSearchIndex(recipe), wordQuery) !== null ||
      normalizeRecipeSearch(cookbook.notes[id] ?? '').includes(query)) return [recipe];
    return [];
  });

  const eligible = useMemo(() => new Map(PLANNER_RECIPES.flatMap((recipe) => {
    const compatible = getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], recipeRestrictions), recipeRestrictions);
    return compatible ? [[recipe.id, compatible] as const] : [];
  })), [recipeRestrictions, recipeSubstitutions]);
  const scheduledRecipe = menuDraft ? eligible.get(menuDraft.recipeId) : undefined;
  const store = selectedStore ?? SUPERMARKETS[0];
  const evaluateBudget = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, store, budgetBasket, datedPlanningPantry),
    [planningPantryStock, datedPlanningPantry, store, budgetBasket]);
  const rows = useMemo(() => resolveMenuEntries(menuEntries, catalog, recipeRestrictions, undefined, preparedMenuBatches),
    [menuEntries, recipeRestrictions, preparedMenuBatches]);
  const scheduledSelections = useMemo(() => getResolvedMenuSelections(rows, undefined, preparedMenuBatches), [rows, preparedMenuBatches]);
  const selectView = (next: CookbookView) => {
    setView(next);
    setSearch('');
  };
  const titleFor = (recipe: PlannerRecipe) => language === 'uk' ? recipe.title : recipe.english.title;
  const openMenuPicker = (recipe: PlannerRecipe) => {
    setMenuDraft(getRecipeMenuDraft(recipe, getMenuSlots(selectedDays, selectedMeals), menuEntries, plannedServings));
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3EAE4] pb-6 dark:border-[#2A372D]">
        <h1 className="flex items-start gap-3 font-serif text-3xl font-semibold leading-snug tracking-tight sm:text-4xl">
          <BookMarked className="mt-1 size-7 shrink-0 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
          {t('Моя кулінарна книга', 'My Cookbook')}
        </h1>
        {savedIds.length > 0 && <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('/recipes')}>
          {t('До каталогу', 'Browse recipes')}<ArrowRight className="size-4" aria-hidden="true" />
        </Button>}
      </div>

      {scheduledTitle && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EDF4EE] px-4 py-3 dark:bg-[#202A22]">
          <p role="status" className="text-sm font-medium">{t(`«${scheduledTitle}» додано до меню.`, `“${scheduledTitle}” added to your menu.`)}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('/menu')}>{t('Відкрити меню', 'Open menu')}</Button>
        </div>
      )}

      <div className="mt-7 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="self-start rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/50 p-3 dark:border-[#2A372D] dark:bg-[#202A22]/60">
          <div role="group" aria-label={t('Збережені рецепти й добірки', 'Saved recipes and collections')} className="space-y-1">
            {([
              { view: 'all', label: t('Усі збережені', 'All saved'), count: savedIds.length, Icon: BookMarked },
              { view: 'favorites', label: t('Обране', 'Favorites'), count: favoriteIds.length, Icon: Heart },
              { view: 'history', label: t('Історія приготувань', 'Cooking history'), count: cookingHistory.length, Icon: History },
              { view: 'ai', label: t('Рецепти, створені ШІ', 'AI-generated recipes'), count: aiRecipes.length, Icon: ChefHat },
            ] as const).map(({ view: key, label, count, Icon }) => (
              <button key={key} type="button" aria-pressed={activeView === key}
                onClick={() => selectView(key)}
                className={navClass(activeView === key)}>
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">{label}</span><span className="tabular-nums">{count}</span>
              </button>
            ))}
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {collections.map(({ id, name, recipeIds }) => (
                <button key={id} type="button" aria-pressed={activeCollection?.id === id} onClick={() => selectView({ collectionId: id })}
                  className={navClass(activeCollection?.id === id)}>
                  <Folder className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words text-left">{name}</span>
                  <span className="tabular-nums">{recipeIds.filter((recipeId) => catalog.has(recipeId)).length}</span>
                </button>
              ))}
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" className="mt-3 w-full"
            onClick={() => setCollectionDialog({ kind: 'new' })}>
            <Plus className="size-4" aria-hidden="true" />{t('Нова добірка', 'New collection')}
          </Button>
        </aside>

        <div className="min-w-0">
          {activeView === 'history' ? (
            <CookingHistory catalog={catalog} onOpenRecipe={(id) => setOpenRecipe(eligible.get(id) ?? catalog.get(id) ?? null)} />
          ) : activeView === 'ai' ? <div className="space-y-3">
            <h2 className="font-serif text-xl font-semibold">{t('Рецепти, створені ШІ', 'AI-generated recipes')}</h2>
            <p className="text-sm text-muted-foreground">{t('Доступні в цьому браузері для поточного акаунта.', 'Available in this browser for the current account.')}</p>
            {aiRecipes.map(({ id, recipe }) => <GeneratedRecipeCard key={id} recipe={recipe} restrictions={recipeRestrictions} onRemove={() =>
              void updateAiRecipes((saved) => ({ recipes: saved.recipes.filter((item) => item.id !== id) }))} />)}
            {!aiRecipes.length && <Button type="button" variant="outline" onClick={() => onNavigate('/assistant')}>
              {t('Відкрити кулінарного помічника', 'Open the cooking assistant')}
            </Button>}
          </div> : <>
          {activeCollection && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 break-words font-serif text-xl font-semibold">{activeCollection.name}</h2>
              <Button type="button" variant="outline" size="sm"
                onClick={() => setCollectionDialog({ kind: 'edit', collectionId: activeCollection.id })}>
                {t('Редагувати добірку', 'Edit collection')}
              </Button>
            </div>
          )}
          {savedIds.length > 0 && (
            <div className="relative mb-4">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
              <input type="search" aria-label={t('Пошук у кулінарній книзі', 'Search cookbook')} value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('Знайти збережений рецепт', 'Find a saved recipe')}
                className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] pl-10 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#2A372D] dark:bg-[#181F1A]" />
            </div>
          )}
          {recipes.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {recipes.map((recipe) => {
                const localized = localizeRecipe(recipe, language);
                const note = cookbook.notes[recipe.id];
                const compatible = eligible.get(recipe.id);
                const memberships = collections.filter(({ recipeIds }) => recipeIds.includes(recipe.id));
                return (
                  <RecipeCard key={recipe.id} favorite={{ recipeId: recipe.id, title: localized.title, inset: true }}
                    className="flex min-w-0 flex-col rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] p-3 dark:border-[#2A372D] dark:bg-[#181F1A]">
                    <button type="button" onClick={() => setOpenRecipe(compatible ?? recipe)}
                      aria-label={t(`Відкрити рецепт · ${localized.title}`, `Open recipe · ${localized.title}`)}
                      className="group w-full cursor-pointer rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
                      <FoodImage src={localized.imageSrc} alt={localized.imageAlt} className="rounded-xl" />
                      <h3 className="mt-2.5 font-serif text-lg font-semibold leading-tight group-hover:text-[#568362] dark:group-hover:text-[#82B38E]">{localized.title}</h3>
                      <p className="mt-2 flex items-center gap-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                        <Clock className="size-3.5" aria-hidden="true" /> {localized.cookingTimeMinutes} {t('хв', 'min')}
                      </p>
                    </button>
                    {memberships.length > 0 && <ul className="mt-2 flex flex-wrap gap-1">
                      {memberships.map(({ id, name }) => <li key={id} className="max-w-full break-words rounded-lg bg-[#EDF4EE] px-2 py-1 text-xs dark:bg-[#202A22]">{name}</li>)}
                    </ul>}
                    {note && <p className="mt-2 line-clamp-2 whitespace-pre-line break-words text-xs text-[#5C695F] dark:text-[#A9B8AC]">{note}</p>}
                    <div className="mt-auto pt-2.5">
                      <div className="flex flex-wrap gap-1 border-t border-[#E3EAE4] pt-2 dark:border-[#2A372D]">
                        <Button type="button" variant="ghost" size="sm" className="px-2 text-xs"
                          onClick={() => setCollectionDialog({ kind: 'assign', recipeId: recipe.id, title: localized.title })}>
                          <Folder className="size-4" aria-hidden="true" />{t('У добірки', 'Collections')}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="px-2 text-xs" onClick={() => setNoteRecipe(recipe)}>
                          <StickyNote className="size-4" aria-hidden="true" />{t('Нотатка', 'Note')}
                        </Button>
                      </div>
                      <Button type="button" variant="secondary" size="sm" className="mt-1 w-full" disabled={!compatible}
                        onClick={() => { if (compatible) openMenuPicker(compatible); }}>
                        <CalendarPlus className="size-4" aria-hidden="true" />{t('Додати до меню', 'Add to menu')}
                      </Button>
                      {!compatible && <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                        {t('Страва несумісна з поточними налаштуваннями меню.', 'This dish is incompatible with your current meal plan settings.')}
                      </p>}
                    </div>
                  </RecipeCard>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/50 p-6 text-center dark:border-[#3A4B3E] dark:bg-[#202A22]/60 sm:p-9">
              <Heart className="mx-auto mb-2 size-6 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
              <h2 className="font-serif text-xl font-semibold">
                {query ? t('Рецептів за запитом немає', 'No recipes match your search')
                  : activeCollection ? t('Добірка поки порожня', 'This collection is empty')
                    : activeView === 'favorites' ? t('В обраному поки порожньо', 'No favorites yet')
                      : t('Збережіть перший рецепт', 'Save your first recipe')}
              </h2>
              {!query && <p className="mt-2 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {activeCollection && savedIds.length > 0
                  ? t('На картці збереженої страви натисніть «У добірки» й оберіть цю добірку.', 'On a saved recipe, choose “Collections” and select this collection.')
                  : t('Натисніть серце біля страви, щоб знайти її тут.', 'Tap the heart on a recipe to find it here.')}
              </p>}
              <Button type="button" size="sm" className="mt-4" onClick={() => {
                if (query) setSearch('');
                else if (activeCollection && savedIds.length > 0) selectView('all');
                else onNavigate('/recipes');
              }}>
                {query ? t('Очистити пошук', 'Clear search')
                  : activeCollection && savedIds.length > 0 ? t('До збережених рецептів', 'See saved recipes')
                    : t('До каталогу рецептів', 'Browse the recipe catalog')}
              </Button>
            </div>
          )}
          </>}
        </div>
      </div>

      {collectionDialog && <CookbookCollectionDialog target={collectionDialog} onClose={() => setCollectionDialog(null)}
        onCreate={(id) => selectView({ collectionId: id })}
        onDelete={(id) => { if (activeCollection?.id === id) selectView('all'); }} />}
      {noteRecipe && (
        <Dialog open onOpenChange={(open) => { if (!open) setNoteRecipe(null); }}>
          <DialogContent className="max-w-md">
            <div className="space-y-4 overflow-y-auto p-5 sm:p-6">
              <div className="space-y-1.5 pr-10">
                <DialogTitle>{t('Нотатка до рецепта', 'Recipe note')}</DialogTitle>
                <DialogDescription>{titleFor(noteRecipe)}</DialogDescription>
              </div>
              <RecipeNoteField recipeId={noteRecipe.id} />
              <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('Зміни зберігаються в цьому браузері.', 'Changes are saved in this browser.')}</p>
              <div className="flex justify-end">
                <Button type="button" size="sm" onClick={() => setNoteRecipe(null)}>{t('Готово', 'Done')}</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {menuDraft && scheduledRecipe && <MenuEntryDialog initial={menuDraft} recipes={[scheduledRecipe]} fixedRecipe weeklyBudget={weeklyBudget}
        estimateChange={(recipe, servings) => withMenuConflicts(evaluateBudget([...scheduledSelections, { recipe, servings }]), rows.filter(({ conflict }) => conflict).length)}
        onClose={() => setMenuDraft(null)} onSave={(draft) => {
          if (!selectedStore) setSelectedStoreId(store.id);
          saveMenuEntry(draft);
          setScheduledTitle(titleFor(scheduledRecipe));
          setMenuDraft(null);
        }} />}
      <RecipeStepsDialog recipe={openRecipe} open={openRecipe !== null} onOpenChange={(open) => { if (!open) setOpenRecipe(null); }} />
    </section>
  );
}

function navClass(selected: boolean) {
  return cn('flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
    selected ? 'bg-[#568362] text-white' : 'text-[#4A584D] hover:bg-[#DCE9DE] dark:text-[#C5D1C7] dark:hover:bg-[#29362C]');
}
