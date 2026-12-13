import { useCookbook } from '@/src/context/CookbookContext';
import { hasCalendarSensitiveStock } from '@/src/lib/groceryRequirements';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Plus, RotateCcw, ShoppingBag, SlidersHorizontal, Undo2 } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner, type RemovedMenuDish } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { BATCH_COOKING_RECIPES } from '@/src/data/recipeThemes';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeMeal, localizeRecipe, localizeWeekDay, SUPERMARKET_META_EN } from '@/src/data/translations';
import { MenuDishCard } from '@/src/components/menu/MenuDishCard';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { MenuPlanningControls } from '@/src/components/menu/MenuPlanningControls';
import { MenuWeekNavigation, type MenuView } from '@/src/components/menu/MenuWeekNavigation';
import { MenuBudgetStatus } from '@/src/components/menu/MenuBudgetStatus';
import { CookingRecordForm } from '@/src/components/recipes/CookingRecordForm';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { GroceryNeedsList } from '@/src/components/shopping/GroceryQuantities';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent } from '@/src/components/ui/dialog';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { accountGenerationPreferences, accountRecipeRestrictions } from '@/src/lib/accountPlanning';
import { useRecommendations } from '@/src/context/useRecommendations';
import { MenuNutritionGoals } from '@/src/components/account/MenuNutritionGoals';
import { canServeSolo, fillEmptyMenuSlots, getBatchServings, getMenuSlots, getResolvedMenuSelections, regenerateMenu, resolveMenuEntries, updateMenuDraft, type AutoMenuOptions, type MenuEntry, type MenuEntryDraft } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';
import { summarizeMenuNutrition } from '@/src/lib/menuNutrition';
import { menuDate, shiftMenuWeek } from '@/src/lib/menuWeeks';
import { getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import { formatServings } from '@/src/lib/recipePortions';
import { estimateRecipeIngredientCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { roundUah } from '@/src/lib/retailMath';
import { cn } from '@/src/lib/utils';
import type { AppRoute } from '@/src/types/navigation';
import type { WeekDayId } from '@/src/types/supermarket';

const publicCatalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
const dayIndex = new Map(WEEK_DAYS.map(({ id }, index) => [id, index]));
const summaryClass = 'min-w-0 rounded-2xl bg-[#EDF4EE] p-3.5 dark:bg-[#202A22]';
const summaryTitle = 'text-xs font-semibold text-[#487253] dark:text-[#9AC9A6]';
const summaryValue = 'mt-1 font-serif text-xl font-semibold tabular-nums';
const summaryDetail = 'mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]';
type DishDialog = { recipe: PlannerRecipe; servings: number; entryId: string; record?: true };

export function MenuPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { language, t } = useSettings();
  const { personal, personalCatalog } = useCookbook();
  const catalogById = useMemo(() => new Map([...publicCatalog, ...personalCatalog]), [personalCatalog]);
  const candidates = useMemo(() => [...PLANNER_RECIPES, ...[...personalCatalog.values()]
    .filter(({ id }) => !personal.recipes[id].archived)], [personalCatalog, personal.recipes]);
  const { menuEntries, menuWeek, savedMenuWeeks, selectMenuWeek, copyPreviousWeek, updateMenu, commitGeneratedMenu, saveMenuEntry,
    recipeRestrictions, recipeSubstitutions, selectedDays, selectedMeals, selectedVibes, diners, weeklyBudget,
    menuPreferences, excludedRecipeIds, removeMenuDish, undoMenuRemoval, plannedServings } = usePlanner();
  const { selectedStore, setSelectedStoreId, subtotalUah, basketMissing, customItems, plannedGroceries, planLoading, planUnavailable,
    planningPantryStock, datedPlanningPantry, budgetBasket, preparedMenuBatches } = useCart();
  const [activeDay, setActiveDay] = useState<WeekDayId>(() =>
    WEEK_DAYS.find(({ id }) => menuEntries.some((entry) => entry.day === id))?.id ??
    WEEK_DAYS.find(({ id }) => selectedDays.includes(id))?.id ?? 'mon'
  );
  const [view, setView] = useState<MenuView>(() => window.matchMedia('(min-width: 1024px)').matches ? 'week' : 'day');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<MenuEntryDraft | null>(null);
  const [openDish, setOpenDish] = useState<DishDialog | null>(null);
  const [removed, setRemoved] = useState<RemovedMenuDish[]>([]);

  useEffect(() => {
    setEditor(null);
    setOpenDish(null);
    setNotice('');
  }, [menuWeek]);

  const priceStore = selectedStore ?? SUPERMARKETS[0];
  const storeLabel = language === 'uk' ? priceStore.name : SUPERMARKET_META_EN[priceStore.id].name;
  const money = (amount: number) => `${amount.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('₴', 'UAH')}`;
  const labelByDay = WEEK_DAYS.map((day) => localizeWeekDay(day, language));
  const labelByMeal = MEAL_OPTIONS.map((meal) => localizeMeal(meal, language));
  const dayFormat = new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  });
  const { enabled, goals, food, recommendations } = usePersonalization();
  const defaultServings = plannedServings;

  const newMealRestrictions = useMemo(() => enabled ? accountRecipeRestrictions(recipeRestrictions, food, true) : recipeRestrictions,
    [enabled, food, recipeRestrictions]);
  const recommendationModel = useRecommendations(newMealRestrictions, true);
  const automaticExclusions = useMemo(() => [...new Set([...excludedRecipeIds, ...recommendations.hidden])],
    [excludedRecipeIds, recommendations.hidden]);
  const recipes = useMemo(() => candidates.flatMap((recipe) =>
    getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], newMealRestrictions), newMealRestrictions) ?? []),
    [candidates, newMealRestrictions, recipeSubstitutions]);
  const scopedRows = useMemo(() => resolveMenuEntries(menuEntries, catalogById, recipeRestrictions, undefined, preparedMenuBatches),
    [menuEntries, catalogById, recipeRestrictions, preparedMenuBatches]);
  const priceIndex = useMemo(() => getRecipePriceIndex(priceStore), [priceStore]);
  const evaluateBudget = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, priceStore, budgetBasket, datedPlanningPantry),
    [planningPantryStock, priceStore, budgetBasket, datedPlanningPantry]);
  const blockedCount = scopedRows.filter(({ conflict }) => conflict).length;
  const budgetQuote = useMemo(() => withMenuConflicts(evaluateBudget(getResolvedMenuSelections(scopedRows, undefined, preparedMenuBatches)), blockedCount),
    [evaluateBudget, scopedRows, blockedCount, preparedMenuBatches]);
  const slots = useMemo(() => getMenuSlots(selectedDays, selectedMeals), [selectedDays, selectedMeals]);
  const generationOptions: AutoMenuOptions = {
    slots, recipes, servings: defaultServings, evaluate: evaluateBudget, weeklyBudget, resolvedEntries: scopedRows, datedStock: hasCalendarSensitiveStock(datedPlanningPantry),
    preferences: enabled ? accountGenerationPreferences(menuPreferences, food) : menuPreferences, selectedVibes, children: diners.children,
    excludedRecipeIds: automaticExclusions, preparedBatches: preparedMenuBatches,
    recipePreference: (recipe) => (recommendationModel.evaluate(recipe)?.score ?? 0) / 8,
    reservedIds: removed.filter(({ week }) => week === menuWeek).map(({ entry }) => entry.id),
  };
  const existingRecipe = useMemo(() => {
    if (editor?.id) return scopedRows.find(({ entry }) => entry.id === editor.id)?.recipe;
    if (editor?.leftoverOf) return scopedRows.find(({ entry }) => entry.id === editor.leftoverOf)?.recipe;
    if (!editor?.substitutions) return null;
    return resolveMenuEntries([{ ...editor, id: 'new' }], catalogById, recipeRestrictions)[0]?.recipe;
  }, [editor, scopedRows, catalogById, recipeRestrictions]);
  const editorRecipes = useMemo(() => existingRecipe
    ? [existingRecipe, ...recipes.filter(({ id }) => id !== existingRecipe.id)] : recipes, [existingRecipe, recipes]);
  const dishes = useMemo(() => scopedRows.map((row) => ({
    ...row, cost: row.recipe ? estimateRecipeIngredientCost(row.recipe, priceIndex, row.entry.servings) : null,
  })), [scopedRows, priceIndex]);
  const dishesBySlot = useMemo(() => {
    const bySlot = new Map<string, typeof dishes>();
    for (const row of dishes) {
      const key = `${row.entry.day}/${row.entry.meal}`;
      const group = bySlot.get(key) ?? [];
      group.push(row);
      bySlot.set(key, group);
    }
    return bySlot;
  }, [dishes]);
  const nutrition = summarizeMenuNutrition(view === 'day' ? scopedRows.filter(({ entry }) => entry.day === activeDay) : scopedRows,
    diners.adults + diners.children);
  const knownNutrition = nutrition.dailyPerPerson;
  const formatNutrient = (amount: number, fractionDigits: number) => amount.toLocaleString(language, { maximumFractionDigits: fractionDigits });
  const approximateCost = dishes.reduce((sum, { cost }) => sum + (cost?.amountUah ?? 0), 0);
  const incompleteCost = blockedCount > 0 || dishes.some(({ cost }) => (cost?.unpriced ?? 0) > 0);

  const estimate = (amount: number, incomplete: boolean) => incomplete
    ? amount > 0 ? t(`Від ${money(amount)}`, `From ${money(amount)}`) : t('Потрібно уточнити', 'Estimate incomplete')
    : `≈ ${money(amount)}`;

  async function commit(draft: MenuEntryDraft) {
    if (!selectedStore) setSelectedStoreId(priceStore.id);
    if (!await saveMenuEntry(draft)) return false;
    setActiveDay(draft.day);
    setEditor(null);
    return true;
  }

  function scheduleAgain(entry: MenuEntry, recipe: PlannerRecipe) {
    const day = WEEK_DAYS[((dayIndex.get(entry.day) ?? 0) + 1) % WEEK_DAYS.length].id;
    setEditor({ recipeId: entry.recipeId, meal: entry.meal, servings: entry.servings, day, substitutions: recipe.ingredientVariant?.applied ?? {} });
  }

  function scheduleCookedServings(entry: MenuEntry, servings: number) {
    const index = dayIndex.get(entry.day) ?? 0;
    const days = WEEK_DAYS.slice(index + 1, index + 3);
    const day = days.find(({ id }) => selectedDays.includes(id))?.id ?? days[0]?.id;
    if (day) setEditor({ recipeId: entry.recipeId, meal: entry.meal, servings, day,
      substitutions: entry.substitutions, leftoverOf: entry.id });
  }

  function estimateRows(draft: MenuEntryDraft) {
    return resolveMenuEntries(updateMenuDraft(menuEntries, draft, draft.id ?? 'menu-preview-new'), catalogById,
      recipeRestrictions, undefined, preparedMenuBatches);
  }

  async function removeDish(entry: MenuEntry, exclude: boolean) {
    const result = await removeMenuDish(entry.id, exclude);
    if (result.status === 'has-dependents') {
      setNotice(t('Спочатку відв’яжіть або видаліть готові порції цієї партії в інших днях.',
        'Unlink or remove the cooked servings of this batch on other days first.'));
    } else if (result.status === 'removed') {
      if (!exclude) setRemoved((items) => [...items, result.dish]);
      setNotice('');
    } else {
      setNotice(t('Не вдалося зберегти видалення в цьому меню.', 'Could not save the removal in this menu.'));
    }
  }

  const undoItem = removed.filter(({ week }) => week === menuWeek).at(-1);
  async function undoRemove() {
    if (!undoItem) return;
    if (await undoMenuRemoval(undoItem)) {
      setRemoved((items) => items.filter((item) => item !== undoItem));
      setNotice('');
    } else {
      setNotice(t('Не вдалося відновити страву. Спробуйте ще раз.', 'Could not restore the dish. Try again.'));
    }
  }

  async function generate(day?: WeekDayId) {
    const next = day || menuEntries.length ? regenerateMenu(menuEntries, generationOptions, day)
      : fillEmptyMenuSlots(menuEntries, generationOptions);
    if (next === menuEntries) {
      setNotice(blockedCount
        ? t('Спочатку перевірте позначені страви.', 'Review the marked dishes before regenerating.')
        : t('З поточними налаштуваннями й оцінками цін іншого варіанта не знайдено.', 'No alternative fits the current settings and price estimates.'));
      return;
    }
    if (!selectedStore) setSelectedStoreId(priceStore.id);
    if (await commitGeneratedMenu(menuEntries, next)) {
      setNotice(day ? t('День оновлено.', 'Day updated.') : t('Автоматичні страви оновлено.', 'Automatically scheduled dishes updated.'));
    } else {
      setNotice(t('Не вдалося зберегти оновлення меню. Перевірте поточний тиждень і повторіть спробу.',
        'The menu update could not be saved. Review the current week and try again.'));
    }
  }

  const shoppingPrice = planLoading ? '…' : planUnavailable || (!selectedStore && dishes.length > 0) ? '—'
    : estimate(subtotalUah, blockedCount > 0 || basketMissing > 0 || customItems.length > 0);
  const budgetKnown = budgetQuote.status === 'verified' || budgetQuote.status === 'reference';
  const remaining = roundUah(weeklyBudget - budgetQuote.amountUah);
  const hasPrevious = Boolean(savedMenuWeeks[shiftMenuWeek(menuWeek, -1)]?.entries.length);
  const displayedDays = view === 'day' ? labelByDay.filter(({ id }) => id === activeDay)
    : view === 'list' ? labelByDay.filter(({ id }) => menuEntries.some((entry) => entry.day === id)) : labelByDay;

  return (
    <section className="mx-auto max-w-[1840px] px-4 py-6 sm:px-6 sm:py-9 2xl:px-10">
      <header className="flex flex-col gap-4 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t('Моє меню', 'My Menu')}</h1>
          <p className="mt-1.5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {t('План домашніх страв і покупок', 'Plan home-cooked meals and grocery shopping')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => onNavigate('/cook')}>
            <SlidersHorizontal aria-hidden="true" />{t('Покроковий планувальник', 'Step-by-step planner')}
          </Button>
          <Button type="button" size="sm" onClick={() => onNavigate('/shopping-list')}>
            <ShoppingBag aria-hidden="true" />{t('Відкрити список покупок', 'Open shopping list')}
          </Button>
        </div>
      </header>

      <MenuWeekNavigation week={menuWeek} view={view} canCopy={hasPrevious} onWeek={selectMenuWeek} onView={setView}
        onCopy={() => void copyPreviousWeek().then((copied) => setNotice(copied
          ? t('Меню попереднього тижня додано у вільні прийоми їжі.', 'Previous week’s menu copied to open meal slots.')
          : t('Для копіювання потрібні вільні прийоми їжі.', 'There are no open meal slots for copying.')))} />

      <dl className="mt-3 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        <div className={summaryClass}>
          <dt className={summaryTitle}>{view === 'day' ? t('Порції страв за день', 'Dish servings for the day') : t('Порції страв за тиждень', 'Dish servings for the week')}</dt>
          <dd className={summaryValue}>{formatServings(nutrition.servings, language)}</dd>
        </div>
        <div className={cn(summaryClass, 'row-span-2 lg:row-span-1')}>
          <dt className={summaryTitle}>{t('За день на одну людину', 'Per person per day')}</dt>
          <dd className={summaryValue}>{knownNutrition ? `${nutrition.complete ? '≈ ' : ''}${formatNutrient(knownNutrition.kcal, 0)} ${t('ккал', 'kcal')}` : '—'}</dd>
          {knownNutrition && nutrition.complete && <dd className={summaryDetail}>
            {t('Б', 'P')} {formatNutrient(knownNutrition.proteinG, 1)} · {t('Ж', 'F')} {formatNutrient(knownNutrition.fatG, 1)} · {t('В', 'C')} {formatNutrient(knownNutrition.carbsG, 1)} {t('г', 'g')}
          </dd>}
          {nutrition.plannedDays > 0 && <dd className={summaryDetail}>
            {!nutrition.complete ? t('За відомими стравами. КБЖУ потребує уточнення.', 'Known dishes only. Macros need confirmation.')
              : view !== 'day' ? t('У середньому за заплановані дні', 'Average over planned days') : t('За стравами цього дня', 'Based on the dishes for this day')}
          </dd>}
        </div>
        <div className={summaryClass}>
          <dt className={summaryTitle}>{t('Вартість інгредієнтів', 'Ingredient cost')}</dt>
          <dd className={summaryValue}>{dishes.length ? estimate(approximateCost, incompleteCost) : '—'}</dd>
          <dd className={summaryDetail}>{t('За стравами тижня', 'For the week’s dishes')} · {storeLabel}</dd>
        </div>
        <div className={summaryClass}>
          <dt className={summaryTitle}>{t('Сума списку покупок', 'Shopping list total')}</dt>
          <dd className={summaryValue}>{shoppingPrice}</dd>
          <dd className={summaryDetail}>{t('За тиждень, із запасами й упаковками', 'For the week, accounting for pantry stock and pack sizes')}</dd>
        </div>
        <div className={summaryClass}>
          <dt className={summaryTitle}>{remaining < 0 ? t('Перевищення бюджету', 'Over budget') : t('Залишок бюджету', 'Budget remaining')}</dt>
          <dd className={summaryValue}>{budgetKnown ? `≈ ${money(Math.abs(remaining))}` : '—'}</dd>
          <dd className={summaryDetail}>{budgetKnown ? t(`Після запланованих покупок · ліміт ${money(weeklyBudget)}`, `After planned purchases · ${money(weeklyBudget)} limit`)
            : t('Потрібно уточнити оцінку закупівлі', 'Shopping estimate needs confirmation')}</dd>
        </div>
      </dl>
      {enabled && <MenuNutritionGoals goals={goals} rows={scopedRows} people={diners.adults + diners.children} />}
      {blockedCount > 0 && (
        <p role="status" className="mt-3 rounded-xl bg-[#FEF0E8] px-4 py-3 text-sm text-[#8E4234] dark:bg-[#372522] dark:text-[#F0A698]">
          {t(`Підсумки неповні. Перевірте позначені страви (${blockedCount}).`, `Totals are partial. Review the marked dishes (${blockedCount}).`)}
        </p>
      )}

      <div className="mt-5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-[#487253] dark:text-[#9AC9A6]">
            <CalendarDays className="size-5" aria-hidden="true" />{t('Розклад на тиждень', 'Weekly schedule')}
          </h2>
          <details className="w-full rounded-xl border border-[#E3EAE4] px-3 py-2 sm:w-auto dark:border-[#3A4B3E]">
            <summary className="cursor-pointer text-sm font-semibold">{t('Налаштування автопідбору', 'Auto-plan settings')}</summary>
            <div className="mt-2 space-y-2">
              <MenuPlanningControls />
              <Button type="button" variant="outline" size="sm" onClick={() => generate()} disabled={!slots.length}>
                <RotateCcw aria-hidden="true" />{t('Оновити автоматичні страви', 'Regenerate automatic dishes')}
              </Button>
            </div>
          </details>
        </div>
        {notice && <p role="status" className="mb-2 text-sm text-[#5C695F] dark:text-[#A9B8AC]">{notice}</p>}
        {view === 'day' && <div role="group" aria-label={t('День тижня', 'Day of the week')} className="mb-2.5 grid grid-cols-7 gap-1.5">
          {labelByDay.map(({ id, shortLabel, fullLabel }) => (
            <button key={id} type="button" aria-label={fullLabel} aria-pressed={activeDay === id} onClick={() => setActiveDay(id)}
              className={cn('min-h-11 min-w-0 cursor-pointer rounded-lg px-1 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                activeDay === id ? 'bg-[#568362] text-white' : 'bg-[#EDF4EE] hover:bg-[#E0ECE2] dark:bg-[#202A22] dark:hover:bg-[#29362C]')}>
              {shortLabel}<span className="block text-xs tabular-nums opacity-90">{menuDate(menuWeek, id).getUTCDate()}</span>
            </button>
          ))}
        </div>}

        {displayedDays.length === 0 && <div className="rounded-2xl border border-dashed border-[#C2D1C5] p-5 text-sm dark:border-[#3A4B3E]">
          <p>{t('На цей тиждень ще немає страв.', 'There are no dishes planned for this week.')}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setView('day')}>
            {t('Додати страву', 'Add a dish')}
          </Button>
        </div>}
        <div className={cn('grid items-start gap-3', view === 'week' && 'sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7',
          view === 'list' && 'lg:grid-cols-2')}>
          {displayedDays.map((day) => {
            const visibleMeals = view === 'list' ? labelByMeal.filter(({ id }) => dishesBySlot.has(`${day.id}/${id}`)) : labelByMeal;
            return <section key={day.id} aria-label={day.fullLabel} className="min-w-0 space-y-2">
              <div className="flex min-h-11 items-center justify-between gap-1 rounded-xl bg-[#DCE9DE] px-2.5 dark:bg-[#293B2D]">
                <div className="min-w-0 py-1.5">
                  <h3 className="font-serif text-base font-semibold leading-tight">
                    {view === 'day' ? day.fullLabel : <button type="button" onClick={() => { setActiveDay(day.id); setView('day'); }}
                      className="cursor-pointer rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
                      {day.fullLabel}
                    </button>}
                  </h3>
                  <time dateTime={menuDate(menuWeek, day.id).toISOString().slice(0, 10)} className="block text-xs text-[#4A584D] dark:text-[#C5D9C9]">{dayFormat.format(menuDate(menuWeek, day.id))}</time>
                </div>
                {selectedDays.includes(day.id) && selectedMeals.length > 0 && <button type="button" onClick={() => generate(day.id)}
                  aria-label={`${t('Перегенерувати день', 'Regenerate day')} · ${day.fullLabel}`}
                  title={t('Перегенерувати день', 'Regenerate day')}
                  className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:hover:bg-[#202A22]">
                  <RotateCcw className="size-4" aria-hidden="true" />
                </button>}
              </div>
              <div className={cn('grid items-start gap-2', view === 'day' && 'sm:grid-cols-2 xl:grid-cols-4')}>
                {visibleMeals.map((meal) => {
                  const meals = dishesBySlot.get(`${day.id}/${meal.id}`) ?? [];
                  const slotLabel = `${day.fullLabel} · ${meal.label}`;
                  return <section key={meal.id} aria-label={slotLabel} className={cn('min-w-0 space-y-1.5 rounded-xl border border-[#E3EAE4] p-1.5 dark:border-[#2A372D]',
                    meals.length > 0 && 'bg-[#EDF4EE]/45 dark:bg-[#202A22]/60')}>
                    <div className="flex items-center justify-between gap-1 pl-1">
                      <h4 className="text-sm font-semibold">{meal.label}</h4>
                      <button type="button" onClick={() => setEditor({ day: day.id, meal: meal.id, recipeId: '', servings: defaultServings })}
                        aria-label={`${t('Додати страву', 'Add dish')} · ${slotLabel}`} title={t('Додати страву', 'Add dish')}
                        className="inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#487253] hover:bg-[#DCE9DE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#9AC9A6] dark:hover:bg-[#29362C]">
                        <Plus className="size-4" aria-hidden="true" />{view !== 'week' && <span>{t('Додати', 'Add')}</span>}
                      </button>
                    </div>
                    {meals.map(({ entry, recipe, cost, conflict }) => {
                      const original = catalogById.get(entry.recipeId);
                      const title = original ? (language === 'uk' ? original.title : original.english.title) : t('Рецепт недоступний', 'Recipe unavailable');
                      const batchServings = getBatchServings(scopedRows, entry);
                      const record = preparedMenuBatches.get(entry.id);
                      const cooked = record?.recipeId === entry.recipeId ? record : undefined;
                      const ready = entry.leftoverOf ? preparedMenuBatches.get(entry.leftoverOf)?.recipeId === entry.recipeId : false;
                      const available = cooked ? Math.min(entry.servings, cooked.servings - batchServings) : entry.servings;
                      const hasBatchConflict = scopedRows.some((row) => row.entry.leftoverOf === entry.id && row.conflict);
                      const reusable = recipe && !entry.leftoverOf && BATCH_COOKING_RECIPES.has(entry.recipeId) &&
                        day.id !== 'sun' && available > 0 && !hasBatchConflict;
                      return <MenuDishCard key={entry.id} entry={entry} recipe={recipe ?? undefined} title={title} conflict={conflict}
                        variant={view} cookedServings={cooked?.servings} readyLeftover={ready}
                        calories={recipe?.nutrition && recipe.ingredientVariant?.nutrition !== 'partial' ? recipe.nutrition.kcal * entry.servings : undefined}
                        price={cost ? estimate(cost.amountUah, cost.unpriced > 0) : undefined}
                        batchServings={batchServings}
                        onOpen={() => { if (recipe) setOpenDish({ recipe, servings: cooked?.servings ?? batchServings, entryId: entry.id }); }}
                        onEdit={cooked ? undefined : () => setEditor(entry)} onDuplicate={() => { if (recipe) scheduleAgain(entry, recipe); }}
                        onTogglePin={() => updateMenu((entries) => entries.map((item) => item.id === entry.id
                          ? { ...item, pinned: item.pinned ? undefined : true } : item))}
                        onExclude={() => removeDish(entry, true)} onRemove={() => removeDish(entry, false)}
                        onReuse={reusable ? () => scheduleCookedServings(entry, available) : undefined}
                        onMarkCooked={recipe && !entry.leftoverOf && !cooked
                          ? () => setOpenDish({ recipe, servings: batchServings, entryId: entry.id, record: true }) : undefined} />;
                    })}
                  </section>;
                })}
              </div>
            </section>;
          })}
        </div>
      </div>

      {undoItem && <div className="sticky bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-10 mt-3 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 py-2 shadow-md dark:border-[#3A4B3E] dark:bg-[#202A22]">
        <p role="status" className="text-sm">{t('Страву видалено.', 'Dish removed.')}</p>
        <Button type="button" variant="outline" size="sm" onClick={undoRemove}><Undo2 aria-hidden="true" />{t('Скасувати видалення', 'Undo removal')}</Button>
      </div>}
      {(menuEntries.length > 0 || subtotalUah > 0) && <div className="mt-3"><MenuBudgetStatus quote={budgetQuote} budget={weeklyBudget} /></div>}
      {planUnavailable && <p role="status" className="mt-3 text-sm">{t('Не вдалося завантажити список продуктів. Спробуйте оновити сторінку.', 'Could not load the grocery requirements. Try reloading the page.')}</p>}
      {!selectedStore && dishes.length > 0 && (
        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => setSelectedStoreId(priceStore.id)}>
          {t(`Розрахувати покупку в «${storeLabel}»`, `Calculate shopping at ${storeLabel}`)}
        </Button>
      )}
      {plannedGroceries.needs.length > 0 && (
        <details className="mt-4 rounded-2xl border border-[#E3EAE4] p-3 dark:border-[#3A4B3E]">
          <summary className="cursor-pointer font-semibold">{t('Необхідні продукти на тиждень', 'Ingredients needed for the week')}</summary>
          <GroceryNeedsList needs={plannedGroceries.needs} className="mt-3 grid gap-x-5 sm:grid-cols-2 lg:grid-cols-3" />
        </details>
      )}
      {editor && <MenuEntryDialog initial={editor} recipes={editorRecipes} weeklyBudget={weeklyBudget}
        estimateChange={(_, __, draft) => {
          const rows = estimateRows(draft);
          return withMenuConflicts(evaluateBudget(getResolvedMenuSelections(rows, undefined, preparedMenuBatches)), rows.filter(({ conflict }) => conflict).length);
        }}
        isSuggestedSwap={(recipe, meal) => {
          const hasCompanion = scopedRows.some(({ entry, recipe }) => recipe &&
            entry.id !== editor.id && entry.day === editor.day && entry.meal === meal);
          if (hasCompanion && (existingRecipe?.dishType === 'side' || existingRecipe?.dishType === 'salad') &&
            !canServeSolo(existingRecipe, meal)) return recipe.dishType === 'side' || recipe.dishType === 'salad';
          return canServeSolo(recipe, meal);
        }}
        isValidPlacement={(draft) => {
          const dependents = draft.id ? scopedRows.filter(({ entry, recipe }) => recipe && entry.leftoverOf === draft.id) : [];
          if (!draft.leftoverOf && dependents.length === 0) return true;
          const proposed = estimateRows(draft);
          return (!draft.leftoverOf || proposed.some(({ entry, recipe }) => entry.id === (draft.id ?? 'menu-preview-new') && recipe)) &&
            dependents.every(({ entry }) => proposed.some((row) => row.entry.id === entry.id && row.recipe));
        }}
        onSave={commit} onClose={() => setEditor(null)} />}
      {openDish?.record ? <Dialog open onOpenChange={(open) => { if (!open) setOpenDish(null); }}>
        <DialogContent className="h-[min(44rem,90dvh)] max-w-2xl max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-none">
          <CookingRecordForm recipe={localizeRecipe(openDish.recipe, language)} attemptId={`menu-cooked:${menuWeek}:${openDish.entryId}`}
            menuEntryId={openDish.entryId} menuWeek={menuWeek} initialServings={openDish.servings}
            onSave={() => { setOpenDish(null); setNotice(t('Страву позначено приготованою. Покупки оновлено.', 'Dish marked as cooked. Shopping updated.')); }}
            onCancel={() => setOpenDish(null)} />
        </DialogContent>
      </Dialog> : <RecipeStepsDialog recipe={openDish?.recipe ?? null} initialServings={openDish?.servings}
        menuEntryId={openDish?.entryId} open={openDish !== null} onOpenChange={(open) => { if (!open) setOpenDish(null); }} />}
    </section>
  );
}
