import { useMemo, useState } from 'react';
import { CalendarDays, Plus, ShoppingBag, SlidersHorizontal } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeMeal, localizeWeekDay, SUPERMARKET_META_EN } from '@/src/data/translations';
import { MenuDishCard } from '@/src/components/menu/MenuDishCard';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { MenuBudgetStatus } from '@/src/components/menu/MenuBudgetStatus';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { GroceryNeedsList } from '@/src/components/shopping/GroceryQuantities';
import { Button } from '@/src/components/ui/button';
import { getPlannedServings } from '@/src/lib/groceryRequirements';
import { getResolvedMenuSelections, resolveMenuEntries, type MenuEntry, type MenuEntryDraft } from '@/src/lib/mealPlan';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';
import { getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import { calculateRecipeNutritionTotal, formatServings } from '@/src/lib/recipePortions';
import { estimateRecipeIngredientCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { cn } from '@/src/lib/utils';
import type { AppRoute } from '@/src/types/navigation';
import type { WeekDayId } from '@/src/types/supermarket';

const catalogById = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
const dayIndex = new Map(WEEK_DAYS.map(({ id }, index) => [id, index]));

export function MenuPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { language, t } = useSettings();
  const { menuEntries, updateMenu, saveMenuEntry, recipeRestrictions, recipeSubstitutions, selectedDays, diners, weeklyBudget } = usePlanner();
  const { selectedStore, setSelectedStoreId, subtotalUah, basketMissing, customItems, plannedGroceries, planLoading, planUnavailable,
    planningPantryStock, getBudgetCartQuantities } = useCart();
  const [activeDay, setActiveDay] = useState<WeekDayId>(() =>
    WEEK_DAYS.find(({ id }) => menuEntries.some((entry) => entry.day === id))?.id ??
    WEEK_DAYS.find(({ id }) => selectedDays.includes(id))?.id ?? 'mon'
  );
  const [editor, setEditor] = useState<MenuEntryDraft | null>(null);
  const [openDish, setOpenDish] = useState<{ recipe: PlannerRecipe; servings: number; entryId: string } | null>(null);

  const priceStore = selectedStore ?? SUPERMARKETS[0];
  const storeLabel = language === 'uk' ? priceStore.name : SUPERMARKET_META_EN[priceStore.id].name;
  const money = (amount: number) => `${amount.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('₴', 'UAH')}`;
  const labelByDay = WEEK_DAYS.map((day) => localizeWeekDay(day, language));
  const labelByMeal = MEAL_OPTIONS.map((meal) => localizeMeal(meal, language));
  const defaultServings = getPlannedServings(diners);

  const recipes = useMemo(() => PLANNER_RECIPES.flatMap((recipe) =>
    getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], recipeRestrictions), recipeRestrictions) ?? []),
  [recipeRestrictions, recipeSubstitutions]);
  const scopedRows = useMemo(() => resolveMenuEntries(menuEntries, catalogById, recipeRestrictions), [menuEntries, recipeRestrictions]);
  const priceIndex = useMemo(() => getRecipePriceIndex(priceStore), [priceStore]);
  const evaluateBudget = useMemo(() => createMenuBudgetEvaluator(planningPantryStock, priceStore, getBudgetCartQuantities),
    [planningPantryStock, priceStore, getBudgetCartQuantities]);
  const blockedCount = scopedRows.filter(({ conflict }) => conflict).length;
  const budgetQuote = useMemo(() => withMenuConflicts(evaluateBudget(getResolvedMenuSelections(scopedRows)), blockedCount),
    [evaluateBudget, scopedRows, blockedCount]);
  const selectionsForEdit = useMemo(() => editor ? getResolvedMenuSelections(scopedRows, editor.id) : [],
    [editor, scopedRows]);
  const existingRecipe = useMemo(() => {
    if (editor?.id) return scopedRows.find(({ entry }) => entry.id === editor.id)?.recipe;
    if (!editor?.substitutions) return null;
    const [copy] = resolveMenuEntries([{ ...editor, id: 'new' }], catalogById, recipeRestrictions);
    return copy?.recipe;
  }, [editor, scopedRows, recipeRestrictions]);
  const editorRecipes = useMemo(() => existingRecipe
    ? [existingRecipe, ...recipes.filter(({ id }) => id !== existingRecipe.id)] : recipes, [existingRecipe, recipes]);
  const dishes = useMemo(() => scopedRows.map(({ entry, recipe, conflict }) => {
    const cost = recipe ? estimateRecipeIngredientCost(recipe, priceIndex, entry.servings) : null;
    return {
      entry, recipe: recipe ?? undefined, conflict,
      calories: recipe ? calculateRecipeNutritionTotal(recipe.nutrition, entry.servings).kcal : 0,
      cost,
    };
  }), [scopedRows, priceIndex]);
  const placedServings = dishes.reduce((sum, { entry, recipe }) => sum + (recipe ? entry.servings : 0), 0);
  const calories = dishes.reduce((sum, dish) => sum + dish.calories, 0);
  const nutritionIncomplete = blockedCount > 0 || dishes.some(({ recipe }) => recipe?.ingredientVariant?.nutrition === 'partial');
  const approximateCost = dishes.reduce((sum, { cost }) => sum + (cost?.amountUah ?? 0), 0);
  const incompleteCost = blockedCount > 0 || dishes.some(({ cost }) => (cost?.unpriced ?? 0) > 0);

  const estimate = (amount: number, incomplete: boolean) => incomplete
    ? amount > 0 ? t(`Від ${money(amount)}`, `From ${money(amount)}`) : t('Потрібно уточнити', 'Estimate incomplete')
    : `≈ ${money(amount)}`;

  function commit(draft: MenuEntryDraft) {
    if (!selectedStore) setSelectedStoreId(priceStore.id);
    saveMenuEntry(draft);
    setActiveDay(draft.day);
    setEditor(null);
  }

  function scheduleAgain(entry: MenuEntry) {
    const day = WEEK_DAYS[((dayIndex.get(entry.day) ?? 0) + 1) % WEEK_DAYS.length].id;
    setEditor({ recipeId: entry.recipeId, meal: entry.meal, servings: entry.servings, day, substitutions: entry.substitutions });
  }

  const shoppingPrice = planLoading ? '…' : planUnavailable || (!selectedStore && dishes.length > 0) ? '—'
    : estimate(subtotalUah, blockedCount > 0 || basketMissing > 0 || customItems.length > 0);

  return (
    <section className="mx-auto max-w-[1500px] px-4 py-9 sm:px-6 sm:py-12 lg:px-8">
      <div className="flex flex-col gap-5 border-b border-[#E3EAE4] pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-[#2A372D]">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t('Моє меню', 'My Menu')}</h1>
          <p className="mt-2 max-w-xl text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Розплануйте страви на тиждень. Порції в меню визначають кількість продуктів у списку покупок.',
               'Plan dishes for the week. The servings on your menu determine the quantities on your shopping list.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => onNavigate('/cook')}>
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            {t('Покроковий планувальник', 'Step-by-step planner')}
          </Button>
          <Button type="button" size="sm" onClick={() => onNavigate('/shopping-list')}>
            <ShoppingBag className="size-4" aria-hidden="true" />
            {t('Відкрити список покупок', 'Open shopping list')}
          </Button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-[#EDF4EE] p-4 dark:bg-[#202A22]">
          <p className="text-xs font-semibold text-[#487253] dark:text-[#9AC9A6]">{t('Заплановано на тиждень', 'Planned for the week')}</p>
          <p className="mt-1 font-serif text-xl font-semibold tabular-nums">{formatServings(placedServings, language)}</p>
          <p className="mt-1 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">{calories.toLocaleString(language, { maximumFractionDigits: 1 })} {t('ккал за всі порції', 'kcal across all servings')}
            {nutritionIncomplete && ` · ${t('КБЖУ потребує уточнення', 'Nutrition needs confirmation')}`}</p>
        </div>
        <div className="rounded-2xl bg-[#EDF4EE] p-4 dark:bg-[#202A22]">
          <p className="text-xs font-semibold text-[#487253] dark:text-[#9AC9A6]">{t('Вартість меню', 'Menu cost')}</p>
          <p className="mt-1 font-serif text-xl font-semibold tabular-nums">{estimate(approximateCost, incompleteCost)}</p>
          <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('За кількістю інгредієнтів у стравах', 'Based on quantities used in the dishes')} · {storeLabel}</p>
        </div>
        <div className="rounded-2xl bg-[#EDF4EE] p-4 dark:bg-[#202A22]">
          <p className="text-xs font-semibold text-[#487253] dark:text-[#9AC9A6]">{t('Сума списку покупок', 'Shopping list total')}</p>
          <p className="mt-1 font-serif text-xl font-semibold tabular-nums">{shoppingPrice}</p>
          <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {t('З урахуванням запасів та упаковок', 'After pantry stock, using pack prices')}
          </p>
        </div>
      </div>
      {(menuEntries.length > 0 || subtotalUah > 0) && (
        <div className="mt-3"><MenuBudgetStatus quote={budgetQuote} budget={weeklyBudget} /></div>
      )}
      {blockedCount > 0 && (
        <p role="status" className="mt-4 rounded-xl bg-[#FEF0E8] px-4 py-3 text-sm text-[#8E4234] dark:bg-[#372522] dark:text-[#F0A698]">
          {t(`Підсумки неповні. Замініть або видаліть позначені страви (${blockedCount}).`,
             `Totals are partial. Replace or remove the marked dishes (${blockedCount}).`)}
        </p>
      )}

      <div className="mt-8">
        <div className="mb-3 flex items-center gap-2 text-[#487253] dark:text-[#9AC9A6]">
          <CalendarDays className="size-5" aria-hidden="true" />
          <h2 className="font-serif text-xl font-semibold">{t('Розклад на тиждень', 'Weekly schedule')}</h2>
        </div>
        <div role="group" aria-label={t('День тижня', 'Day of the week')} className="mb-3 grid grid-cols-7 gap-1.5 xl:hidden">
          {labelByDay.map(({ id, shortLabel, fullLabel }) => (
            <button key={id} type="button" aria-label={fullLabel} aria-pressed={activeDay === id} onClick={() => setActiveDay(id)}
              className={cn('min-w-0 cursor-pointer rounded-lg px-1 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                activeDay === id ? 'bg-[#568362] text-white' : 'bg-[#EDF4EE] hover:bg-[#E0ECE2] dark:bg-[#202A22] dark:hover:bg-[#29362C]')}>
              {shortLabel}
            </button>
          ))}
        </div>

        <div className="xl:grid xl:grid-cols-7 xl:grid-rows-[auto_repeat(4,auto)] xl:gap-2.5">
          {labelByDay.map((day) => (
            <section key={day.id} aria-label={day.fullLabel} className={cn(
              'gap-2.5 sm:grid-cols-2 xl:row-span-5 xl:grid xl:grid-cols-1 xl:grid-rows-subgrid',
              day.id === activeDay ? 'grid' : 'hidden'
            )}>
              <h3 className="rounded-xl bg-[#DCE9DE] px-3 py-2.5 font-serif text-base font-semibold sm:col-span-2 xl:col-span-1 dark:bg-[#293B2D]">
                {day.fullLabel}
              </h3>
              {labelByMeal.map((meal) => {
                const meals = dishes.filter(({ entry }) => entry.day === day.id && entry.meal === meal.id);
                const slotServings = meals.reduce((sum, { entry }) => sum + entry.servings, 0);
                const slotLabel = `${day.fullLabel} · ${meal.label}`;
                return (
                  <section key={meal.id} aria-label={slotLabel} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/45 p-2 dark:border-[#2A372D] dark:bg-[#202A22]/60">
                    <div className="px-0.5">
                      <h4 className="text-sm font-semibold">{meal.label}</h4>
                      {meals.length > 0 && <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{formatServings(slotServings, language)}</p>}
                    </div>
                    {meals.map(({ entry, recipe, calories, cost, conflict }) => {
                      const original = catalogById.get(entry.recipeId);
                      const title = original ? (language === 'uk' ? original.title : original.english.title) : t('Рецепт недоступний', 'Recipe unavailable');
                      return (
                        <MenuDishCard key={entry.id} entry={entry} recipe={recipe} title={title} conflict={conflict}
                          calories={calories} price={cost ? estimate(cost.amountUah, cost.unpriced > 0) : undefined}
                          onOpen={() => { if (recipe) setOpenDish({ recipe, servings: entry.servings, entryId: entry.id }); }}
                          onEdit={() => setEditor(entry)} onDuplicate={() => scheduleAgain(entry)}
                          onRemove={() => updateMenu((entries) => entries.filter(({ id }) => id !== entry.id))}
                        />
                      );
                    })}
                    <button type="button" onClick={() => setEditor({ day: day.id, meal: meal.id, recipeId: '', servings: defaultServings })}
                      aria-label={`${t('Додати страву', 'Add dish')} · ${slotLabel}`}
                      className={cn('flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#C2D1C5] px-1.5 py-1.5 text-xs font-semibold text-[#487253] hover:bg-[#DCE9DE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:text-[#9AC9A6] dark:hover:bg-[#29362C]',
                        meals.length > 0 && 'mt-auto')}>
                      <Plus className="size-4 shrink-0" aria-hidden="true" />
                      {t('Додати страву', 'Add dish')}
                    </button>
                  </section>
                );
              })}
            </section>
          ))}
        </div>
      </div>

      {planUnavailable && (
        <p role="status" className="mt-5 text-sm">{t('Не вдалося завантажити список продуктів. Спробуйте оновити сторінку.', 'Could not load the grocery requirements. Try reloading the page.')}</p>
      )}
      {!selectedStore && dishes.length > 0 && (
        <Button type="button" size="sm" variant="outline" className="mt-5" onClick={() => setSelectedStoreId(priceStore.id)}>
          {t(`Розрахувати покупку в «${storeLabel}»`, `Calculate shopping at ${storeLabel}`)}
        </Button>
      )}
      {plannedGroceries.needs.length > 0 && (
        <details className="mt-6 rounded-2xl border border-[#E3EAE4] p-4 dark:border-[#2A372D]">
          <summary className="cursor-pointer font-semibold">{t('Необхідні продукти на тиждень', 'Ingredients needed for the week')}</summary>
          <GroceryNeedsList needs={plannedGroceries.needs} className="mt-3 grid gap-x-5 sm:grid-cols-2 lg:grid-cols-3" />
        </details>
      )}
      {editor && <MenuEntryDialog initial={editor} recipes={editorRecipes} weeklyBudget={weeklyBudget}
        estimateChange={(recipe, servings) => withMenuConflicts(evaluateBudget([...selectionsForEdit, { recipe, servings }]),
          scopedRows.filter(({ entry, conflict }) => conflict && entry.id !== editor.id).length)}
        onSave={commit} onClose={() => setEditor(null)} />}
      <RecipeStepsDialog recipe={openDish?.recipe ?? null} initialServings={openDish?.servings} menuEntryId={openDish?.entryId} open={openDish !== null}
        onOpenChange={(open) => { if (!open) setOpenDish(null); }} />
    </section>
  );
}
