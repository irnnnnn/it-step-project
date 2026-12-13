import { useMemo, useState } from 'react';
import { ArrowRight, BookMarked, CalendarPlus, ChefHat, Clock, Folder, Heart, History, Pencil, Plus, Search, StickyNote, Trash2 } from 'lucide-react';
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
import { foodTokens, searchStem } from '@/src/lib/food/normalize';
import { getRecipeSearchFields, getRecipeSearchIndex, normalizeRecipeSearch, prepareRecipeQuery, rankRecipeSearch } from '@/src/lib/recipeSearch';
import { cn } from '@/src/lib/utils';
import type { AppRoute } from '@/src/types/navigation';
import { FoodImage } from '@/src/components/common/FoodImage';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { CookbookCollectionDialog, type CollectionDialogTarget } from '@/src/components/recipes/CookbookCollectionDialog';
import { GeneratedRecipeCard } from '@/src/components/assistant/GeneratedRecipe';
import { CookingHistory } from '@/src/components/recipes/CookingHistory';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import { RecipeCard } from '@/src/components/recipes/RecipeCard';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { PersonalRecipeEditor } from '@/src/components/recipes/PersonalRecipeEditor';
import { CookbookRecipeProfile } from '@/src/components/recipes/CookbookRecipeProfile';
import { Button } from '@/src/components/ui/button';

type CookbookView = 'all' | 'favorites' | 'own' | 'history' | 'ai';
type CookbookSort = 'saved' | 'title' | 'lastCooked' | 'rating';

const publicCatalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));

export function CookbookPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { cookbook, editCookbook, personal, personalCatalog, updatePersonal } = useCookbook();
  const { language, t } = useSettings();
  const { recipeRestrictions, recipeSubstitutions, menuEntries, selectedMeals, selectedDays, plannedServings, weeklyBudget, saveMenuEntry } = usePlanner();
  const { selectedStore, setSelectedStoreId, planningPantryStock, datedPlanningPantry, budgetBasket, cookingHistory, preparedMenuBatches } = useCart();
  const [view, setView] = useState<CookbookView>('all');
  const [collectionId, setCollectionId] = useState<string>();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<CookbookSort>('saved');
  const [collectionDialog, setCollectionDialog] = useState<CollectionDialogTarget | null>(null);
  const [openRecipeId, setOpenRecipeId] = useState<string>();
  const [profileId, setProfileId] = useState<string>();
  const [editor, setEditor] = useState<{ id?: string }>();
  const [menuDraft, setMenuDraft] = useState<MenuEntryDraft | null>(null);
  const [scheduledTitle, setScheduledTitle] = useState('');
  const [notice, setNotice] = useState('');
  const [archiveError, setArchiveError] = useState(false);

  const catalog = useMemo(() => new Map([...publicCatalog, ...personalCatalog]), [personalCatalog]);
  const { collections } = cookbook;
  const activeCollection = collections.find(({ id }) => id === collectionId);
  const ownIds = Object.keys(personal.recipes).filter((id) => personal.recipes[id].kind === 'own' && !personal.recipes[id].archived);
  const aiIds = Object.keys(personal.recipes).filter((id) => personal.recipes[id].kind === 'ai' && !personal.recipes[id].archived);
  const isVisible = (id: string) => catalog.has(id) && !personal.recipes[id]?.archived;
  const savedIds = [...new Set([...ownIds, ...aiIds, ...getSavedRecipeIds(cookbook)])].filter(isVisible);
  const favoriteIds = cookbook.favoriteIds.filter(isVisible);
  const visibleIds = activeCollection?.recipeIds.filter(isVisible) ??
    (view === 'favorites' ? favoriteIds : view === 'own' ? ownIds : view === 'ai' ? aiIds : savedIds);
  const query = normalizeRecipeSearch(search);
  const wordQuery = prepareRecipeQuery(search);
  const stems = foodTokens(search).map(searchStem);
  const lastCooked = useMemo(() => {
    const dates = new Map<string, string>();
    for (const dish of cookingHistory) if (!dish.reversed && (dates.get(dish.recipeId) ?? '') < dish.cookedAt) dates.set(dish.recipeId, dish.cookedAt);
    return dates;
  }, [cookingHistory]);
  const titleFor = (recipe: PlannerRecipe) => language === 'uk' ? recipe.title : recipe.english.title;
  const recipes = visibleIds.flatMap((id) => {
    const recipe = catalog.get(id);
    if (!recipe) return [];
    const tags = (personal.profiles[id]?.tags ?? []).join(' ');
    const text = `${cookbook.notes[id] ?? ''} ${tags}`;
    const tagStems = foodTokens(tags).map(searchStem);
    return !query || getRecipeSearchFields(recipe).some((field) => field.includes(query)) ||
      rankRecipeSearch(getRecipeSearchIndex(recipe), wordQuery) !== null || normalizeRecipeSearch(text).includes(query) ||
      (stems.length && stems.every((stem) => tagStems.some((tag) => tag.startsWith(stem)))) ? [recipe] : [];
  });
  if (sort !== 'saved') recipes.sort((left, right) => (sort === 'lastCooked' ?
    (lastCooked.get(right.id) ?? '').localeCompare(lastCooked.get(left.id) ?? '') : sort === 'rating' ?
    (personal.profiles[right.id]?.rating ?? 0) - (personal.profiles[left.id]?.rating ?? 0) : 0) ||
    titleFor(left).localeCompare(titleFor(right), language));

  const eligible = useMemo(() => new Map([...catalog.values()].flatMap((recipe) => {
    const compatible = getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], recipeRestrictions), recipeRestrictions);
    return compatible ? [[recipe.id, compatible] as const] : [];
  })), [catalog, recipeRestrictions, recipeSubstitutions]);
  const recipeFor = (id: string | undefined) => id ? eligible.get(id) ?? catalog.get(id) : undefined;
  const openRecipe = recipeFor(openRecipeId);
  const profileRecipe = recipeFor(profileId);
  const scheduledRecipe = menuDraft ? eligible.get(menuDraft.recipeId) : undefined;
  const store = selectedStore ?? SUPERMARKETS[0];
  const evaluateBudget = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, store, budgetBasket, datedPlanningPantry),
    [planningPantryStock, datedPlanningPantry, store, budgetBasket]);
  const rows = useMemo(() => resolveMenuEntries(menuEntries, catalog, recipeRestrictions, undefined, preparedMenuBatches),
    [catalog, menuEntries, recipeRestrictions, preparedMenuBatches]);
  const scheduledSelections = useMemo(() => getResolvedMenuSelections(rows, undefined, preparedMenuBatches), [rows, preparedMenuBatches]);
  const selectView = (next: CookbookView, collection?: string) => {
    setCollectionId(collection);
    setView(next);
    setSearch('');
  };

  async function setArchived(id: string, archived: boolean) {
    const result = await updatePersonal((current) => {
      const recipe = current.recipes[id];
      return !recipe || recipe.archived === archived ? current : { ...current, recipes: { ...current.recipes, [id]: { ...recipe, archived } } };
    });
    const saved = result.recipes[id]?.archived === archived;
    setArchiveError(!saved);
    setNotice(saved ? archived ? t('Рецепт переміщено до видалених.', 'Recipe moved to recently removed.') : t('Рецепт відновлено.', 'Recipe restored.')
      : t('Не вдалося оновити рецепт. Повторіть спробу.', 'Could not update the recipe. Try again.'));
  }

  function recipeActions(recipe: PlannerRecipe) {
    const compatible = eligible.get(recipe.id);
    const saved = personal.recipes[recipe.id];
    const profile = personal.profiles[recipe.id];
    const memberships = collections.filter(({ recipeIds }) => recipeIds.includes(recipe.id));
    const labels = [...(profile?.tags ?? []), ...memberships.map(({ name }) => name)];
    const last = lastCooked.get(recipe.id);
    const title = titleFor(recipe);
    return <div className="mt-auto space-y-2 border-t border-border pt-2">
      {!!labels.length && <ul className="flex flex-wrap gap-1">
        {labels.map((label, index) => <li key={index} className="max-w-full break-words rounded-lg bg-secondary px-2 py-1 text-xs">{label}</li>)}
      </ul>}
      {cookbook.notes[recipe.id] && <p className="line-clamp-2 whitespace-pre-line break-words text-xs text-muted-foreground">{cookbook.notes[recipe.id]}</p>}
      {(profile?.rating || last) && <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        {profile?.rating && <span>{t('Оцінка', 'Rating')} {profile.rating}/5</span>}
        {last && <span>{t('Востаннє готували', 'Last cooked')} <time dateTime={last}>{new Date(last).toLocaleDateString(language)}</time></span>}
      </p>}
      <div className="flex flex-wrap gap-1">
        {saved?.kind === 'ai' && <FavoriteRecipeButton recipeId={recipe.id} title={title} />}
        <Button type="button" variant="ghost" size="sm" onClick={() => setCollectionDialog({ kind: 'assign', recipeId: recipe.id, title })}>
          <Folder size={15} aria-hidden="true" />{t('У добірки', 'Collections')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setProfileId(recipe.id)}>
          <StickyNote size={15} aria-hidden="true" />{t('Нотатка', 'Note')}
        </Button>
        {saved?.kind === 'own' && <Button type="button" variant="ghost" size="sm" onClick={() => setEditor({ id: recipe.id })}>
          <Pencil size={15} aria-hidden="true" />{t('Редагувати', 'Edit')}
        </Button>}
        {!saved && cookbook.libraryIds?.includes(recipe.id) && <Button type="button" variant="ghost" size="icon"
          aria-label={t(`Прибрати зі збережених · ${title}`, `Remove from saved · ${title}`)}
          onClick={() => { void editCookbook({ type: 'removeSaved', recipeId: recipe.id }); }}><Trash2 size={15} aria-hidden="true" /></Button>}
        {saved && <Button type="button" variant="ghost" size="icon" aria-label={t(`Видалити рецепт · ${title}`, `Remove recipe · ${title}`)}
          onClick={() => { void setArchived(recipe.id, true); }}><Trash2 size={15} aria-hidden="true" /></Button>}
        {saved?.kind === 'ai' && <Button type="button" variant="outline" size="sm" onClick={() => setOpenRecipeId(recipe.id)}>
          {t('Відкрити рецепт', 'Open recipe')}
        </Button>}
      </div>
      <Button type="button" variant="secondary" size="sm" className="w-full" disabled={!compatible}
        onClick={() => compatible && setMenuDraft(getRecipeMenuDraft(compatible, getMenuSlots(selectedDays, selectedMeals), menuEntries, plannedServings))}>
        <CalendarPlus size={15} aria-hidden="true" />{t('Додати до меню', 'Add to menu')}
      </Button>
      {!compatible && <p className="text-xs text-muted-foreground">{t('Страва несумісна з поточними налаштуваннями меню.',
        'This dish is incompatible with your current meal plan settings.')}</p>}
    </div>;
  }

  const editingRecipe = editor?.id ? personal.recipes[editor.id] : undefined;
  const archivedIds = Object.keys(personal.recipes).filter((id) => personal.recipes[id].archived);

  return <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
      <h1 className="flex items-start gap-3 font-serif text-3xl font-semibold leading-snug tracking-tight sm:text-4xl">
        <BookMarked className="mt-1 size-7 shrink-0 text-primary" aria-hidden="true" />{t('Моя кулінарна книга', 'My Cookbook')}
      </h1>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setEditor({})}><Plus size={16} aria-hidden="true" />{t('Новий рецепт', 'New recipe')}</Button>
        {savedIds.length > 0 && <Button type="button" variant="outline" onClick={() => onNavigate('/recipes')}>
          {t('До каталогу', 'Browse recipes')}<ArrowRight size={16} aria-hidden="true" />
        </Button>}
      </div>
    </div>

    {notice && <p role={archiveError ? 'alert' : 'status'} className="mt-3 text-sm">{notice}</p>}
    {scheduledTitle && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary px-4 py-3">
      <p role="status" className="text-sm font-medium">{t(`«${scheduledTitle}» додано до меню.`, `“${scheduledTitle}” added to your menu.`)}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('/menu')}>{t('Відкрити меню', 'Open menu')}</Button>
    </div>}

    <div className="mt-6 grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="self-start rounded-2xl border border-border bg-secondary/60 p-3">
        <div role="group" aria-label={t('Збережені рецепти й добірки', 'Saved recipes and collections')} className="grid grid-cols-2 gap-1 lg:grid-cols-1">
          {([
            ['all', t('Усі рецепти', 'All recipes'), savedIds.length, BookMarked],
            ['favorites', t('Обране', 'Favorites'), favoriteIds.length, Heart],
            ['own', t('Власні рецепти', 'My recipes'), ownIds.length, Pencil],
            ['ai', t('Рецепти, створені ШІ', 'AI-generated recipes'), aiIds.length, ChefHat],
            ['history', t('Історія приготувань', 'Cooking history'), cookingHistory.length, History],
          ] as const).map(([key, label, count, Icon]) => <button key={key} type="button" aria-pressed={!activeCollection && view === key}
            onClick={() => selectView(key)} className={navClass(!activeCollection && view === key)}>
            <Icon className="size-4 shrink-0" aria-hidden="true" /><span className="flex-1 text-left">{label}</span><span className="tabular-nums">{count}</span>
          </button>)}
        </div>
        <details className="mt-2 border-t border-border" open={activeCollection || collections.length === 0 ? true : undefined}>
          <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold">{t('Добірки', 'Collections')} · {collections.length}</summary>
          <div className="max-h-52 space-y-1 overflow-y-auto">
            {collections.map(({ id, name, recipeIds }) => <button key={id} type="button" aria-pressed={activeCollection?.id === id}
              onClick={() => selectView('all', id)} className={navClass(activeCollection?.id === id)}>
              <Folder className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words text-left">{name}</span><span className="tabular-nums">{recipeIds.filter(isVisible).length}</span>
            </button>)}
          </div>
          <Button type="button" variant="outline" size="sm" className="mt-1 w-full" onClick={() => setCollectionDialog({ kind: 'new' })}>
            <Plus size={16} aria-hidden="true" />{t('Нова добірка', 'New collection')}
          </Button>
        </details>
      </aside>

      <div className="min-w-0">
        {view === 'history' ? <CookingHistory catalog={catalog} onOpenRecipe={setOpenRecipeId} /> : <>
          {activeCollection && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 break-words font-serif text-xl font-semibold">{activeCollection.name}</h2>
            <Button type="button" variant="outline" size="sm" onClick={() => setCollectionDialog({ kind: 'edit', collectionId: activeCollection.id })}>
              {t('Редагувати добірку', 'Edit collection')}
            </Button>
          </div>}
          {!!savedIds.length && <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-primary" aria-hidden="true" />
              <input type="search" aria-label={t('Пошук у кулінарній книзі', 'Search cookbook')} value={search}
                onChange={(event) => setSearch(event.target.value)} placeholder={t('Назва, інгредієнт або тег', 'Name, ingredient or tag')}
                className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
            </div>
            <select aria-label={t('Сортувати рецепти', 'Sort recipes')} value={sort} onChange={(event) => setSort(event.target.value as CookbookSort)}
              className="h-11 rounded-xl border border-border bg-background px-3 text-sm">
              <option value="saved">{t('Порядок у книзі', 'Cookbook order')}</option>
              <option value="title">{t('За назвою', 'By name')}</option>
              <option value="lastCooked">{t('За датою приготування', 'By last cooked')}</option>
              <option value="rating">{t('За оцінкою', 'By rating')}</option>
            </select>
          </div>}
          {recipes.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {recipes.map((recipe) => {
              const saved = personal.recipes[recipe.id];
              if (saved?.kind === 'ai') return <GeneratedRecipeCard key={recipe.id} recipe={saved.recipe} restrictions={recipeRestrictions}>
                {recipeActions(recipe)}
              </GeneratedRecipeCard>;
              const localized = localizeRecipe(recipe, language);
              return <RecipeCard key={recipe.id} favorite={{ recipeId: recipe.id, title: localized.title, inset: true }}
                className="flex min-w-0 flex-col rounded-2xl border border-border bg-background p-3">
                <button type="button" onClick={() => setOpenRecipeId(recipe.id)} aria-label={t(`Відкрити рецепт · ${localized.title}`, `Open recipe · ${localized.title}`)}
                  className="group w-full cursor-pointer rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <FoodImage src={localized.imageSrc} alt={localized.imageAlt} className="rounded-xl" />
                  <h3 className="mt-2.5 break-words font-serif text-lg font-semibold leading-tight group-hover:text-primary">{localized.title}</h3>
                  {localized.cookingTimeMinutes > 0 && <p className="mb-2 mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock size={13} aria-hidden="true" />{localized.cookingTimeMinutes} {t('хв', 'min')}
                  </p>}
                </button>
                {recipeActions(recipe)}
              </RecipeCard>;
            })}
          </div> : <div className="rounded-2xl border border-dashed border-border bg-secondary/50 p-6 text-center sm:p-9">
            <h2 className="font-serif text-xl font-semibold">{query ? t('Рецептів за запитом немає', 'No recipes match your search')
              : activeCollection ? t('Добірка поки порожня', 'This collection is empty')
              : view === 'own' ? t('Власних рецептів ще немає', 'No personal recipes yet')
              : view === 'ai' ? t('Збережених AI-рецептів ще немає', 'No saved AI recipes yet')
              : view === 'favorites' ? t('В обраному поки порожньо', 'No favorites yet')
              : t('Збережіть перший рецепт', 'Save your first recipe')}</h2>
            <Button type="button" size="sm" className="mt-4" onClick={() => {
              if (query) setSearch('');
              else if (activeCollection && savedIds.length) selectView('all');
              else if (view === 'own') setEditor({});
              else onNavigate(view === 'ai' ? '/assistant' : '/recipes');
            }}>
              {query ? t('Очистити пошук', 'Clear search') : activeCollection && savedIds.length ? t('До збережених рецептів', 'See saved recipes')
                : view === 'own' ? t('Створити рецепт', 'Create recipe') : view === 'ai' ? t('Відкрити кулінарного помічника', 'Open the cooking assistant')
                  : t('До каталогу рецептів', 'Browse the recipe catalog')}
            </Button>
          </div>}
          {view === 'all' && !activeCollection && archivedIds.length > 0 && <details className="mt-5 rounded-xl border border-border px-3">
            <summary className="cursor-pointer py-3 text-sm font-semibold">{t('Видалені рецепти', 'Recently removed recipes')} · {archivedIds.length}</summary>
            <ul className="divide-y divide-border">{archivedIds.map((id) => <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0 break-words text-sm">{catalog.get(id)?.title}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => { void setArchived(id, false); }}>{t('Відновити', 'Restore')}</Button>
            </li>)}</ul>
          </details>}
        </>}
      </div>
    </div>

    {collectionDialog && <CookbookCollectionDialog target={collectionDialog} onClose={() => setCollectionDialog(null)}
      onCreate={(id) => selectView('all', id)} onDelete={(id) => { if (collectionId === id) selectView('all'); }} />}
    {profileRecipe && <CookbookRecipeProfile key={profileRecipe.id} recipeId={profileRecipe.id} title={titleFor(profileRecipe)} onClose={() => setProfileId(undefined)} />}
    {editor && <PersonalRecipeEditor id={editor.id} initial={editingRecipe?.kind === 'own' ? editingRecipe.recipe : undefined}
      onClose={() => setEditor(undefined)} onSaved={() => {
        setEditor(undefined);
        selectView('own');
        setArchiveError(false);
        setNotice(t('Рецепт збережено.', 'Recipe saved.'));
      }} />}
    {menuDraft && scheduledRecipe && <MenuEntryDialog initial={menuDraft} recipes={[scheduledRecipe]} fixedRecipe weeklyBudget={weeklyBudget}
      estimateChange={(recipe, servings) => withMenuConflicts(evaluateBudget([...scheduledSelections, { recipe, servings }]), rows.filter(({ conflict }) => conflict).length)}
      onClose={() => setMenuDraft(null)} onSave={async (draft) => {
        if (!selectedStore) setSelectedStoreId(store.id);
        if (!await saveMenuEntry(draft)) return false;
        setScheduledTitle(titleFor(scheduledRecipe));
        setMenuDraft(null);
        return true;
      }} />}
    <RecipeStepsDialog recipe={openRecipe ?? null} open={openRecipe !== undefined} onOpenChange={(open) => { if (!open) setOpenRecipeId(undefined); }} />
  </section>;
}

function navClass(selected: boolean) {
  return cn('flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
    selected ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary');
}
