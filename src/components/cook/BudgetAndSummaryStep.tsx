import { useCookbook } from '@/src/context/CookbookContext';
import { hasCalendarSensitiveStock } from '@/src/lib/groceryRequirements';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock,
  Flame,
  ListChecks,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { BUDGET_MAX, BUDGET_MIN, DIET_STYLES, KITCHEN_APPLIANCES, RECIPE_VIBES } from '@/src/data/planner';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import {
  localizeDiet,
  localizeProduct,
  localizeRecipe,
  localizeStore,
  localizeVibe,
} from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { RecipeSummary } from '@/src/types/navigation';
import type {
  AllergenId,
  DietStyleId,
  DinersState,
  DislikedFoodId,
  KitchenApplianceId,
  MealTypeId,
  RecipeVibeId,
  SupermarketInfo,
  WeekDayId,
} from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { ScrollReveal } from '@/src/components/common/ScrollReveal';
import { SupermarketLogo } from '@/src/components/cook/SupermarketLogo';
import { ProductPriceSource } from '@/src/components/cook/ProductPriceSource';
import { GroceryQuantities, GroceryReview } from '@/src/components/shopping/GroceryQuantities';
import { PantryMatchBadge, RecipeShoppingEstimate } from '@/src/components/recipes/RecipeMatchDetails';
import { MenuEntryDialog } from '@/src/components/menu/MenuEntryDialog';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import { MenuPlanningControls } from '@/src/components/menu/MenuPlanningControls';
import { MenuBudgetStatus } from '@/src/components/menu/MenuBudgetStatus';
import { MenuCoverageStatus } from '@/src/components/menu/MenuCoverageStatus';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { accountGenerationPreferences, accountRecipeRestrictions } from '@/src/lib/accountPlanning';
import { useRecommendations } from '@/src/context/useRecommendations';
import { assessMenuCoverage, fillEmptyMenuSlots, regenerateMenu, getResolvedMenuSelections, resolveMenuEntries, getMenuSlots, getRecipeMenuDraft, type MenuEntryDraft } from '@/src/lib/mealPlan';
import { roundUah } from '@/src/lib/retailMath';
import { createMenuBudgetEvaluator, withMenuConflicts } from '@/src/lib/menuBudget';
import { compareRecipeMatches, createRecipeMatcher, getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import { cn } from '@/src/lib/utils';

const BUDGET_STEP = 100;
const BUDGET_PRESETS = [2000, 3500, 5000, 8000, 12000];

interface BudgetStepProps {
  weeklyBudget: number;
  onChangeBudget: (value: number) => void;
  diners: DinersState;
  daysCount: number;
  mealsCount: number;
  pantryCount: number | null;
  onBack: () => void;
  onCalculate: () => void;
}

export function BudgetStep({
  weeklyBudget,
  onChangeBudget,
  diners,
  daysCount,
  mealsCount,
  pantryCount,
  onBack,
  onCalculate,
}: BudgetStepProps) {
  const { language, t } = useSettings();
  const locale = language === 'uk' ? 'uk-UA' : 'en-US';
  const currency = language === 'uk' ? '₴' : 'UAH';

  const totalPeople = Math.max(1, diners.adults + diners.children);
  const perDay = Math.round(weeklyBudget / Math.max(1, daysCount));
  const perPerson = Math.round(weeklyBudget / totalPeople);

  return (
    <div className="mt-10 space-y-10">
      <div className="max-w-2xl">
        <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
          {t('Твій бюджет на тиждень', 'Your weekly grocery budget')}
        </h2>
        <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
          {pantryCount === null
            ? t('Задайте суму до 15 000 грн. Для цього меню покупки розраховуються без домашніх запасів.',
              'Set a budget up to 15,000 UAH. Shopping for this menu is calculated without pantry stock.')
            : t('Задайте суму до 15 000 грн для покупок з урахуванням домашніх запасів і збережених цін мережі.',
              'Set a budget up to 15,000 UAH for groceries based on pantry stock and saved store prices.')}
        </p>
      </div>

      <div className="rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-6 sm:p-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
              {t('Орієнтовний бюджет на тиждень', 'Target weekly budget')}
            </div>
            <div className="mt-2 font-serif text-4xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1] sm:text-5xl">
              {weeklyBudget.toLocaleString(locale)} {currency}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {BUDGET_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeBudget(preset)}
                className={cn(
                  'rounded-xl px-3.5 py-2 text-xs font-semibold tabular-nums transition-colors active:scale-95 cursor-pointer',
                  weeklyBudget === preset
                    ? 'bg-[#568362] dark:bg-[#639470] text-white'
                    : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
                )}
              >
                {preset.toLocaleString(locale)} {currency}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8">
          <label htmlFor="weekly-budget-range" className="sr-only">
            {t('Бюджет на тиждень у гривнях', 'Weekly budget in UAH')}
          </label>
          <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-medium">
            {t('Точна сума, грн', 'Exact amount, UAH')}
            <input type="number" min={BUDGET_MIN} max={BUDGET_MAX} inputMode="numeric" value={weeklyBudget}
              className="h-10 w-28 rounded-lg border border-[#D2DDD4] px-2 dark:border-[#3A4B3E] dark:bg-[#202A22]"
              onChange={(event) => onChangeBudget(Math.max(BUDGET_MIN, Math.min(BUDGET_MAX, Math.trunc(Number(event.target.value) || 0))))} />
          </label>
          <input
            id="weekly-budget-range"
            type="range"
            min={BUDGET_MIN}
            max={BUDGET_MAX}
            step={BUDGET_STEP}
            value={weeklyBudget}
            onChange={(e) => onChangeBudget(Number(e.target.value))}
            className="h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[#EDF4EE] dark:bg-[#202A22] accent-[#568362] dark:accent-[#639470]"
          />
          <div className="mt-2.5 flex justify-between text-xs font-medium tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
            <span>
              {BUDGET_MIN.toLocaleString(locale)} {currency}
            </span>
            <span>
              {((BUDGET_MIN + BUDGET_MAX) / 2).toLocaleString(locale)} {currency}
            </span>
            <span>
              {BUDGET_MAX.toLocaleString(locale)} {currency}
            </span>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-6 sm:grid-cols-3">
          <div className="rounded-2xl bg-[#EDF4EE]/60 dark:bg-[#202A22] p-4">
            <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t('На один день готування', 'Per cooking day')}
            </div>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
              ~{perDay.toLocaleString(locale)} {currency}
            </div>
          </div>

          <div className="rounded-2xl bg-[#EDF4EE]/60 dark:bg-[#202A22] p-4">
            <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t('На одну особу за тиждень', 'Per person / week')}
            </div>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
              ~{perPerson.toLocaleString(locale)} {currency}
            </div>
          </div>

          <div className="rounded-2xl bg-[#EDF4EE]/60 dark:bg-[#202A22] p-4">
            <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t('Уже є вдома продуктів', 'Already in your pantry')}
            </div>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#568362] dark:text-[#82B38E]">
              {pantryCount === null ? t('Запаси пропущено', 'Pantry skipped') : `${pantryCount} ${t('позицій', 'items')}`}
            </div>
          </div>
        </div>
      </div>

      <MenuPlanningControls />

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#4A584D] dark:text-[#A9B8AC] tabular-nums">
          {language === 'uk'
            ? `Розрахунок для ${diners.adults} дорослих і ${diners.children} дітей · ${daysCount} дн. · ${mealsCount} прийоми їжі`
            : `Calculated for ${diners.adults} adults & ${diners.children} children · ${daysCount} days · ${mealsCount} meal types`}
          <p className="mt-1 text-xs">
            {t('Розрахунок оновлює автоматичні страви й зберігає ручні правки.',
               'Recalculating updates automatically scheduled dishes and keeps your manual edits.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            className="bg-[#FDFCFA] dark:bg-[#181F1A] hover:bg-[#FDFCFA]/80 dark:hover:bg-[#181F1A]/80"
            onClick={onBack}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('Назад', 'Back')}</span>
          </Button>
          <Button type="button" size="lg" className="cta-header-btn h-auto min-h-11 max-w-full whitespace-normal py-2 text-left" onClick={onCalculate}>
            <span>{t('Підібрати рецепти і бюджет', 'Match recipes & budget')}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

interface SummaryStepProps {
  selectedStore: SupermarketInfo | null;
  diners: DinersState;
  selectedMeals: MealTypeId[];
  selectedDays: WeekDayId[];
  selectedAppliances: KitchenApplianceId[];
  selectedDiet: DietStyleId;
  selectedVibes: RecipeVibeId[];
  selectedAllergens: AllergenId[];
  selectedDislikes: DislikedFoodId[];
  weeklyBudget: number;
  onSelectRecipe: (recipe: RecipeSummary) => void;
  onGoToStoreStep: () => void;
  onBackToBudget: () => void;
  onBackToPantry: () => void;
  onReviewSchedule: () => void;
  onReviewRestrictions: () => void;
  onOpenShoppingList: () => void;
  onOpenMenu: () => void;
  onOpenCatalog: () => void;
}

type RecipeFilterMode = 'all' | 'planned' | 'pantry_best';

export function SummaryStep({
  selectedStore,
  diners,
  selectedMeals,
  selectedDays,
  selectedAppliances,
  selectedDiet,
  selectedVibes,
  selectedAllergens,
  selectedDislikes,
  weeklyBudget,
  onSelectRecipe,
  onGoToStoreStep,
  onBackToBudget,
  onBackToPantry,
  onReviewSchedule,
  onReviewRestrictions,
  onOpenShoppingList,
  onOpenMenu,
  onOpenCatalog,
}: SummaryStepProps) {
  const { language, t } = useSettings();
  const locale = language === 'uk' ? 'uk-UA' : 'en-US';
  const currency = language === 'uk' ? '₴' : 'UAH';

  const formatPrice = (val: number) =>
    language === 'uk'
      ? `${val.toFixed(2).replace('.', ',')} ₴`
      : `${val.toFixed(2)} UAH`;

  const {
    cartItems,
    totalItemsCount,
    subtotalUah,
    basketMissing,
    customItems,
    budgetBasket,
    addItem,
    setQuantity,
    planningPantryStock: pantryStock,
    datedPlanningPantry,
    plannedGroceries,
    planLoading,
    planUnavailable,
    preparedMenuBatches,
  } = useCart();

  const {
    activeStep,
    menuEntries,
    commitGeneratedMenu,
    saveMenuEntry,
    hasInitializedPlan,
    usePantryForPlan,
    recipeRestrictions,
    recipeSubstitutions,
    menuPreferences,
    excludedRecipeIds,
  } = usePlanner();
  const { personal, personalCatalog } = useCookbook();
  const candidates = useMemo(() => [...PLANNER_RECIPES, ...[...personalCatalog.values()]
    .filter(({ id }) => !personal.recipes[id].archived)], [personalCatalog, personal.recipes]);
  const [recipeFilter, setRecipeFilter] = useState<RecipeFilterMode>('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [editor, setEditor] = useState<MenuEntryDraft | null>(null);

  const { enabled, food, recommendations } = usePersonalization();
  const { plannedServings: effectivePortions } = usePlanner();

  const restrictions = useMemo(() => enabled ? accountRecipeRestrictions(recipeRestrictions, food, true) : recipeRestrictions,
    [enabled, food, recipeRestrictions]);
  const recommendationModel = useRecommendations(restrictions, true);
  const automaticExclusions = useMemo(() => [...new Set([...excludedRecipeIds, ...recommendations.hidden])],
    [excludedRecipeIds, recommendations.hidden]);
  const matchedRecipes = useMemo(() => {
    const matchRecipe = createRecipeMatcher(pantryStock, selectedStore, datedPlanningPantry);
    return candidates.flatMap((recipe) => {
      const compatible = getCompatibleRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], restrictions), restrictions);
      if (!compatible) return [];
      const vibeHits = recipe.vibes.filter((v) => selectedVibes.includes(v)).length;
      const mealHits = recipe.meals.filter((m) => selectedMeals.includes(m)).length;
      return [matchRecipe(compatible, effectivePortions, vibeHits * 2 + mealHits * 3)];
    }).sort(compareRecipeMatches);
  }, [candidates, restrictions, recipeSubstitutions, selectedVibes, selectedMeals, pantryStock, effectivePortions, selectedStore, datedPlanningPantry]);

  const slots = useMemo(() => getMenuSlots(selectedDays, selectedMeals), [selectedDays, selectedMeals]);
  const compatibleRecipes = useMemo(() => matchedRecipes.map(({ recipe }) => recipe), [matchedRecipes]);
  const canonicalRecipes = useMemo(() => new Map([...PLANNER_RECIPES.map((recipe) => [recipe.id, recipe] as const), ...personalCatalog]), [personalCatalog]);
  const resolvedEntries = useMemo(() => resolveMenuEntries(menuEntries, canonicalRecipes, recipeRestrictions, undefined, preparedMenuBatches),
    [menuEntries, canonicalRecipes, recipeRestrictions, preparedMenuBatches]);
  const conflictCount = resolvedEntries.filter(({ conflict }) => conflict).length;
  const evaluateBudget = useMemo(() => selectedStore ? createMenuBudgetEvaluator(pantryStock, selectedStore, budgetBasket, datedPlanningPantry) : null,
    [pantryStock, selectedStore, budgetBasket, datedPlanningPantry]);
  const autoOptions = useMemo(() => evaluateBudget ? ({
    slots, recipes: compatibleRecipes, servings: effectivePortions, evaluate: evaluateBudget, weeklyBudget, resolvedEntries, datedStock: hasCalendarSensitiveStock(datedPlanningPantry),
    preferences: enabled ? accountGenerationPreferences(menuPreferences, food) : menuPreferences, excludedRecipeIds: automaticExclusions,
    selectedVibes, children: diners.children, preparedBatches: preparedMenuBatches,
    recipePreference: (recipe: PlannerRecipe) => (recommendationModel.evaluate(recipe)?.score ?? 0) / 8,
  }) : null, [slots, compatibleRecipes, effectivePortions, evaluateBudget, weeklyBudget, resolvedEntries, datedPlanningPantry, menuPreferences,
    automaticExclusions, selectedVibes, diners.children, preparedMenuBatches, enabled, food, recommendationModel]);
  const coverage = useMemo(() => autoOptions && (hasInitializedPlan || conflictCount) ? assessMenuCoverage(menuEntries, autoOptions) : null,
    [autoOptions, hasInitializedPlan, menuEntries, conflictCount]);
  const selectionsForEdit = useMemo(() => editor ? getResolvedMenuSelections(resolvedEntries, editor.id, preparedMenuBatches) : [],
    [editor, resolvedEntries, preparedMenuBatches]);
  const menuCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { recipeId } of menuEntries) counts.set(recipeId, (counts.get(recipeId) ?? 0) + 1);
    return counts;
  }, [menuEntries]);
  const plannedMatches = compatibleRecipes.filter(({ id }) => menuCounts.has(id)).length;
  const hasEmptySlots = slots.some((slot) => !menuEntries.some(({ day, meal }) => slot.day === day && slot.meal === meal));

  const autoPickRecipesWithinBudget = useCallback((refreshAutomatic: boolean, allowIncompletePrices = false) => {
    if (activeStep !== 'summary' || !autoOptions || conflictCount) return;
    // Calculate outside the persistence lock and keep any concurrent menu edits.
    const options = { ...autoOptions, allowIncompletePrices };
    const next = refreshAutomatic && menuEntries.length
      ? regenerateMenu(menuEntries, options)
      : fillEmptyMenuSlots(menuEntries, options);
    void commitGeneratedMenu(menuEntries, next);
  }, [activeStep, autoOptions, conflictCount, menuEntries, commitGeneratedMenu]);

  useEffect(() => {
    if (selectedStore && !hasInitializedPlan && !conflictCount) {
      autoPickRecipesWithinBudget(true);
    }
  }, [selectedStore, hasInitializedPlan, autoPickRecipesWithinBudget, conflictCount]);

  const handleScheduleRecipe = (recipe: PlannerRecipe) => {
    setEditor(getRecipeMenuDraft(recipe, slots, menuEntries, effectivePortions));
  };

  const emptyPlanningPantry = Object.keys(pantryStock).length === 0;
  const hasPantryMatches = matchedRecipes.some(({ coverage }) => coverage > 0);
  const activeRecipeFilter = recipeFilter === 'pantry_best' && !hasPantryMatches ? 'all' : recipeFilter;
  const displayedRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return matchedRecipes.filter(({ recipe, coverage }) => {
      if (activeRecipeFilter === 'planned' && !menuCounts.has(recipe.id)) {
        return false;
      }
      if (activeRecipeFilter === 'pantry_best' && coverage === 0) {
        return false;
      }
      if (!q) return true;
      const matchesTitle =
        recipe.title.toLowerCase().includes(q) ||
        recipe.english.title.toLowerCase().includes(q);
      const matchesIng =
        recipe.ingredients.some((i) => i.name.toLowerCase().includes(q)) ||
        recipe.english.ingredients.some((i) => i.name.toLowerCase().includes(q));
      return matchesTitle || matchesIng;
    });
  }, [matchedRecipes, activeRecipeFilter, menuCounts, recipeSearch]);

  if (!selectedStore || !evaluateBudget) {
    return (
      <div className="mt-10 rounded-3xl border border-dashed border-[#C2D1C5] dark:border-[#3A4B3E] bg-[#EDF4EE]/40 dark:bg-[#202A22]/60 p-10 text-center">
        <Store
          className="mx-auto h-8 w-8 text-[#568362] dark:text-[#82B38E]"
          aria-hidden="true"
        />
        <p className="mt-3 font-serif text-xl font-medium text-[#222B24] dark:text-[#F1F5F1]">
          {t('Спочатку оберіть супермаркет', 'Please choose a supermarket first')}
        </p>
        <p className="mt-1.5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
          {t(
            'Поверніться на перший крок, щоб ми могли порахувати вартість продуктів, яких бракує, за цінами обраного магазину.',
            'Return to step one so we can calculate missing ingredient costs using your selected store’s prices.'
          )}
        </p>
        <div className="mt-6">
          <Button type="button" onClick={onGoToStoreStep}>
            {t('Обрати супермаркет', 'Choose supermarket')}
          </Button>
        </div>
      </div>
    );
  }

  const localizedStore = localizeStore(selectedStore, language);
  const projectedCost = coverage?.quote.amountUah ?? subtotalUah;
  const remainingBudget = roundUah(weeklyBudget - projectedCost);
  const budgetIncomplete = conflictCount > 0 || (coverage?.quote.unresolved ?? basketMissing + customItems.length) > 0;
  const shoppingIncomplete = conflictCount > 0 || basketMissing > 0 || customItems.length > 0;
  const budgetProgressPct = Math.round((projectedCost / Math.max(1, weeklyBudget)) * 100);
  const rawDiet = DIET_STYLES.find((d) => d.id === selectedDiet);
  const dietLabel = rawDiet
    ? localizeDiet(rawDiet, language).label
    : t('Без обмежень', 'No restrictions');

  return (
    <div className="mt-10 space-y-12">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:p-8 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Wallet
                className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
                aria-hidden="true"
              />
              <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                {t(
                  'Бюджет і вартість списку покупок',
                  'Budget & grocery list total'
                )}
              </h2>
            </div>
            <SupermarketLogo id={localizedStore.id} />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-[#FDFCFA] dark:bg-[#181F1A] p-4">
              <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {t('Бюджет на тиждень', 'Weekly budget')}
              </div>
              <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                {weeklyBudget.toLocaleString(locale)} {currency}
              </div>
            </div>

            <div className="rounded-2xl bg-[#FDFCFA] dark:bg-[#181F1A] p-4">
              <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {language === 'uk'
                  ? `Докупка в ${localizedStore.name} (${totalItemsCount} шт.)`
                  : `Top-up at ${localizedStore.name} (${totalItemsCount} pcs)`}
              </div>
              <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#568362] dark:text-[#82B38E]">
                {shoppingIncomplete ? subtotalUah > 0
                  ? t(`Від ${formatPrice(subtotalUah)}`, `From ${formatPrice(subtotalUah)}`)
                  : t('Потрібно уточнити', 'Needs confirmation') : formatPrice(subtotalUah)}
              </div>
            </div>

            <div className="rounded-2xl bg-[#FDFCFA] dark:bg-[#181F1A] p-4">
              <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {remainingBudget >= 0
                  ? budgetIncomplete ? t('Максимальний залишок за відомими цінами', 'Maximum balance at known prices')
                    : t('Орієнтовний залишок', 'Estimated balance')
                  : t('Перевищення', 'Over budget')}
              </div>
              <div
                className={cn(
                  'mt-1 font-serif text-2xl font-semibold tabular-nums',
                  remainingBudget >= 0
                    ? 'text-[#222B24] dark:text-[#F1F5F1]'
                    : 'text-[#B94A3E] dark:text-[#E07A6E]'
                )}
              >
                {formatPrice(Math.abs(remainingBudget))}
              </div>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex justify-between text-xs font-medium text-[#4A584D] dark:text-[#A9B8AC] tabular-nums">
              <span>
                {budgetIncomplete
                  ? t(`Щонайменше ${budgetProgressPct}% від бюджету`, `At least ${budgetProgressPct}% of weekly budget`)
                  : t(`Використано ${budgetProgressPct}% від бюджету`, `${budgetProgressPct}% of weekly budget used`)}
              </span>
              <span>
                {usePantryForPlan ? t(`Удома є ${Object.keys(pantryStock).length} продуктів`, `At home: ${Object.keys(pantryStock).length} items`)
                  : t('Запаси пропущено', 'Pantry skipped')}
                {' · '}{t(`Страв у меню: ${menuEntries.length}`, `Scheduled dishes: ${menuEntries.length}`)}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#FDFCFA] dark:bg-[#181F1A]">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  remainingBudget >= 0
                    ? 'bg-[#568362] dark:bg-[#639470]'
                    : 'bg-[#B94A3E]'
                )}
                style={{ width: `${Math.min(100, budgetProgressPct)}%` }}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDFCFA] dark:bg-[#181F1A] p-4">
            <p className="text-xs leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
              {language === 'uk'
                ? `Автопідбір складає домашнє меню за збереженими цінами «${localizedStore.name}». Для позицій без ціни можна створити чернетку.`
                : `Auto-planning uses saved pack prices from ${localizedStore.name}. A draft can include unpriced items.`}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => autoPickRecipesWithinBudget(false)}
                disabled={conflictCount > 0 || matchedRecipes.length === 0 || !hasEmptySlots ||
                  Boolean(coverage && (coverage.quote.unresolved > 0 || coverage.quote.amountUah > weeklyBudget))}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{t('Автопідбір під бюджет', 'Auto-fit to budget')}</span>
              </Button>
              <Button type="button" variant="outline" size="sm"
                disabled={conflictCount > 0 || matchedRecipes.length === 0 || !hasEmptySlots ||
                  Boolean(coverage && coverage.quote.amountUah > weeklyBudget)}
                onClick={() => autoPickRecipesWithinBudget(false, true)}>
                {t('Чернетка з неповними цінами', 'Draft with partial prices')}
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={onOpenMenu}>
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                {t('Відкрити моє меню', 'Open my menu')}
              </Button>
              <Button type="button" size="sm" onClick={onOpenShoppingList}>
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                <span>
                  {t('Список покупок', 'Shopping list')} ({totalItemsCount})
                </span>
              </Button>
            </div>
          </div>
          <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('Підбір допомагає спланувати домашні страви. Індивідуальний раціон підбирає дієтолог.', 'Use this plan for home cooking. A dietitian can help plan an individualized diet.')}</p>
          {hasEmptySlots && !conflictCount && <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {t('У чернетці частину цін може бути не враховано. Відповідність бюджету потрібно перевірити після уточнення цін.',
              'A draft may have missing prices. Check the budget after confirming those prices.')}
          </p>}
          {coverage && (
            <div className="mt-3">
              <MenuBudgetStatus quote={coverage.quote} budget={weeklyBudget} />
              <MenuCoverageStatus coverage={coverage} onAddSuggested={() => {
                const suggestion = coverage.suggestion;
                if (suggestion) void saveMenuEntry({ ...suggestion.slot, recipeId: suggestion.recipe.id, servings: effectivePortions });
              }} onReviewSchedule={onReviewSchedule} onReviewRestrictions={onReviewRestrictions}
                onReviewBudget={onBackToBudget} onReviewPantry={onBackToPantry} onReviewStore={onGoToStoreStep} onOpenMenu={onOpenMenu} />
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-6 sm:p-8 lg:col-span-5">
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
              {t('Ваші параметри плану', 'Your plan preferences')}
            </h3>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-2">
                <dt className="text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Магазин цін', 'Price store')}
                </dt>
                <dd className="font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {localizedStore.name}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-2 tabular-nums">
                <dt className="text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Їстимуть', 'Diners')}
                </dt>
                <dd className="font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {language === 'uk'
                    ? `${diners.adults} дор., ${diners.children} діт. (${effectivePortions} порц.)`
                    : `${diners.adults} adults, ${diners.children} kids (${effectivePortions} serv.)`}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-2 tabular-nums">
                <dt className="text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Графік', 'Schedule')}
                </dt>
                <dd className="font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {language === 'uk'
                    ? `${selectedDays.length} дн. · ${selectedMeals.length} прийоми`
                    : `${selectedDays.length} days · ${selectedMeals.length} meals`}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-2">
                <dt className="text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Стиль харчування', 'Diet style')}
                </dt>
                <dd className="font-semibold text-[#568362] dark:text-[#82B38E]">
                  {dietLabel}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-2 tabular-nums">
                <dt className="text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Кухонна техніка', 'Appliances')}
                </dt>
                <dd className="font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {selectedAppliances.length} {t('з', 'of')}{' '}
                  {KITCHEN_APPLIANCES.length}
                </dd>
              </div>
              <div className="flex justify-between gap-4 tabular-nums">
                <dt className="text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Виключення', 'Exclusions')}
                </dt>
                <dd className="font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {language === 'uk'
                    ? `${selectedAllergens.length} алергій · ${selectedDislikes.length} нелюблених`
                    : `${selectedAllergens.length} allergies · ${selectedDislikes.length} dislikes`}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onBackToPantry}
            >
              <span>{t('Змінити продукти вдома', 'Edit pantry')}</span>
            </Button>
            {(coverage?.counts.budget ?? 0) === 0 && (
              <Button type="button" variant="outline" size="sm" onClick={onBackToBudget}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{t('Змінити бюджет', 'Edit budget')}</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Matched recipes */}
      <div className="border-t border-[#E3EAE4] dark:border-[#2A372D] pt-10">
        <ScrollReveal yOffset={18} amount="some">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
              {language === 'uk'
                ? `Підібрано з бази · ${matchedRecipes.length} відповідних страв`
                : `Matched from catalog · ${matchedRecipes.length} dishes`}
            </div>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
              {t(
                'Рецепти під ваші продукти та бюджет',
                'Recipes matched to your pantry & budget'
              )}
            </h3>
            <p className="mt-1.5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
              {t(
                emptyPlanningPantry
                  ? 'Оцінка покупок охоплює всі потрібні інгредієнти. Рецепти відповідають вашим обмеженням і доступній техніці.'
                  : 'Відсоток показує, яку частку потрібних кількостей покривають ваші запаси. Підбір враховує алергени, тип харчування та кухонну техніку.',
                emptyPlanningPantry
                  ? 'Grocery estimates cover all required ingredients. Recipes respect your restrictions and available appliances.'
                  : 'The percentage shows how much of the required quantities your pantry covers. Matches respect your allergens, diet, and kitchen appliances.'
              )}
            </p>
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C695F] dark:text-[#A9B8AC]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={recipeSearch}
              onChange={(e) => setRecipeSearch(e.target.value)}
              placeholder={t(
                'Пошук страви чи інгредієнта...',
                'Search dish or ingredient...'
              )}
              aria-label={t('Пошук у підібраних рецептах', 'Search matched recipes')}
              className="h-11 w-full rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] pl-10 pr-4 text-sm text-[#222B24] dark:text-[#F1F5F1] placeholder:text-[#768479] dark:placeholder:text-[#839387] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: 'all',
                  label: t(
                    `Усі підходящі (${matchedRecipes.length})`,
                    `All matched (${matchedRecipes.length})`
                  ),
                },
                {
                  id: 'planned',
                  label: t(
                    `У плані (${plannedMatches})`,
                    `In plan (${plannedMatches})`
                  ),
                },
                {
                  id: 'pantry_best',
                  label: t('З моїх продуктів удома', 'Uses my pantry'),
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRecipeFilter(tab.id)}
                aria-pressed={activeRecipeFilter === tab.id}
                disabled={tab.id === 'pantry_best' && !hasPantryMatches}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer tabular-nums',
                  activeRecipeFilter === tab.id
                    ? 'bg-[#568362] dark:bg-[#639470] text-white'
                    : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {selectedVibes.length > 0 && (
            <div className="text-xs font-medium text-[#568362] dark:text-[#82B38E]">
              {t('Формат:', 'Style:')}{' '}
              {selectedVibes
                .map((id) => {
                  const raw = RECIPE_VIBES.find((v) => v.id === id);
                  return raw ? localizeVibe(raw, language).label : undefined;
                })
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <Button type="button" variant="outline" size="sm" onClick={onOpenCatalog}>
            <BookOpen className="size-4" aria-hidden="true" />
            {t('Переглянути всі рецепти', 'Browse all recipes')}
          </Button>
        </div>
        </ScrollReveal>

        {displayedRecipes.length > 0 ? (
          <div className="mt-7 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {displayedRecipes.map((match, index) => {
              const { recipe } = match;
              const scheduledCount = menuCounts.get(recipe.id) ?? 0;
              const isPlanned = scheduledCount > 0;
              const localized = localizeRecipe(recipe, language);
              return (
                <ScrollReveal
                  key={recipe.id}
                  delay={(index % 3) * 0.07}
                  yOffset={24}
                  className="flex"
                >
                  <motion.article
                    whileHover={{ y: -3 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                    className={cn(
                      'group relative flex w-full flex-col justify-between rounded-3xl border p-4 transition-colors',
                      isPlanned
                        ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE]/45 dark:bg-[#202A22]/85'
                        : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A]'
                    )}
                  >
                  <FavoriteRecipeButton recipeId={recipe.id} title={localized.title} className="absolute right-6 top-6 z-10" />
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectRecipe(recipe)}
                      className="block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                    >
                      <FoodImage
                        src={localized.imageSrc}
                        alt={localized.imageAlt}
                        aspectClassName="aspect-[4/3]"
                      />

                      <div className="pt-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
                          <span>{localized.category}</span>
                          <PantryMatchBadge match={match} />
                        </div>

                        <h4 className="mt-1.5 font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1] transition-colors group-hover:text-[#568362] dark:group-hover:text-[#82B38E]">
                          {localized.title}
                        </h4>

                        <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                          {localized.shortDescription}
                        </p>
                        {recipe.methodLabel && (
                          <p className="mt-2 text-xs font-medium text-[#568362] dark:text-[#82B38E]">{recipe.methodLabel[language]}</p>
                        )}
                        <RecipeShoppingEstimate match={match} />
                      </div>
                    </button>

                    <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock
                          className="h-3.5 w-3.5 text-[#568362] dark:text-[#82B38E]"
                          aria-hidden="true"
                        />
                        <span>
                          {localized.cookingTimeMinutes} {t('хв', 'min')}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users
                          className="h-3.5 w-3.5 text-[#568362] dark:text-[#82B38E]"
                          aria-hidden="true"
                        />
                        <span>
                          {effectivePortions} {t('порц.', 'serv.')}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Flame
                          className="h-3.5 w-3.5 text-[#568362] dark:text-[#82B38E]"
                          aria-hidden="true"
                        />
                        <span>
                          {localized.nutrition ? `${localized.nutrition.kcal.toLocaleString(language, { maximumFractionDigits: 1 })} ${t('ккал', 'kcal')}` : t('КБЖВ невідомі', 'Nutrition unknown')}
                        </span>
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      {localized.nutrition && (language === 'uk'
                        ? `КБЖУ: Б ${localized.nutrition.proteinG} г · Ж ${localized.nutrition.fatG} г · В ${localized.nutrition.carbsG} г`
                        : `Macros: P ${localized.nutrition.proteinG} g · F ${localized.nutrition.fatG} g · C ${localized.nutrition.carbsG} g`)}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-3.5">
                    <button
                      type="button"
                      onClick={() => onSelectRecipe(recipe)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#568362] dark:text-[#82B38E] transition-colors hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] hover:text-[#487253] dark:hover:text-[#9AC9A6] active:scale-95 cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('Інструкція', 'Instructions')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleScheduleRecipe(recipe)}
                      className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-all duration-200 active:scale-95 cursor-pointer tabular-nums',
                        isPlanned
                          ? 'bg-[#568362] dark:bg-[#639470] text-white hover:bg-[#487253] dark:hover:bg-[#74A681]'
                          : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
                      )}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isPlanned
                        ? t(`Додати ще · у меню ×${scheduledCount}`, `Add again · in menu ×${scheduledCount}`)
                        : t('У план', 'Add to plan')}</span>
                    </button>
                  </div>
                </motion.article>
                </ScrollReveal>
              );
            })}
          </div>
        ) : (
          <ScrollReveal yOffset={16}>
            <div className="mt-6 rounded-2xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/45 dark:bg-[#202A22]/60 p-8 text-center">
              <ShoppingBag
                className="mx-auto h-7 w-7 text-[#568362] dark:text-[#82B38E]"
                aria-hidden="true"
              />
              <p className="mt-3 font-serif text-xl font-medium text-[#222B24] dark:text-[#F1F5F1]">
                {matchedRecipes.length === 0
                  ? t('Жоден рецепт не відповідає вашим налаштуванням', 'No recipes match your settings')
                  : t('Рецептів за цим запитом не знайдено', 'No recipes match these filters')}
              </p>
              <p className="mt-1.5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {matchedRecipes.length === 0
                  ? t(
                      'У каталозі немає страв, які одночасно відповідають вибраному харчуванню, обмеженням щодо продуктів і наявній техніці.',
                      'The catalog has no dishes that satisfy your diet, ingredient restrictions, and available appliances together.',
                    )
                  : t(
                      'Оберіть «Усі підходящі» або змініть пошуковий запит.',
                      'Select “All matched” or adjust your search.',
                    )}
              </p>
              {matchedRecipes.length === 0 && (
                <Button type="button" variant="secondary" className="mt-4" onClick={onReviewRestrictions}>
                  {t('Переглянути налаштування', 'Review settings')}
                </Button>
              )}
            </div>
          </ScrollReveal>
        )}
      </div>

      {/* Concise calculated grocery list strictly derived from planned recipes */}
      <ScrollReveal yOffset={22} amount="some">
        <div className="border-t border-[#E3EAE4] dark:border-[#2A372D] pt-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
              {language === 'uk'
                ? `Розрахунок під ваш план · Ціни ${localizedStore.name}`
                : `Calculated for your plan · ${localizedStore.name} prices`}
            </div>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
              {t(
                'Що потрібно докупити до обраних страв',
                'Missing groceries for planned dishes'
              )}
            </h3>
            <p className="mt-1 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
              {t(
                'Сума враховує упаковки у списку. Позиції для ручного уточнення відображаються окремо.',
                'The total covers packs in the list. Items that need manual review are shown separately.'
              )}
            </p>
          </div>

          <Button type="button" variant="secondary" onClick={onOpenShoppingList}>
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            <span>{t('Перейти до списку покупок', 'Go to shopping list')}</span>
          </Button>
        </div>

        <div className="mt-4">
          <GroceryReview needs={plannedGroceries.review} />
        </div>
        {planLoading && (
          <p role="status" className="mt-4 text-sm">{t('Розраховуємо покупки…', 'Calculating shopping list…')}</p>
        )}
        {planUnavailable && (
          <p role="status" className="mt-4 text-sm">{t('Не вдалося завантажити рецепти плану.', 'Could not load the planned recipes.')}</p>
        )}
        {cartItems.length > 0 ? (
          <div className="mt-6 rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-5 sm:p-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cartItems.map(({ product, quantity, lineTotalUah, planned }) => {
                const localizedProd = localizeProduct(product, language);
                return (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/45 dark:bg-[#202A22]/75 p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-[#222B24] dark:text-[#F1F5F1]">
                        {localizedProd.name}
                      </div>
                      <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                        {localizedProd.unit} · {formatPrice(localizedProd.priceUah)}
                      </div>
                      {planned && (
                        <div className="mt-2">
                          <GroceryQuantities need={planned.need} purchase={{ pack: planned.pack, quantity }} />
                        </div>
                      )}
                      <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                        <ProductPriceSource source={product.priceSource} brandId={product.retailProduct?.brandId}
                          lastPrice={product.lastRecordedPrice} priceUah={product.priceUah} />
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="flex items-center gap-1 rounded-lg border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-0.5">
                        <button
                          type="button"
                          aria-label={`${t('Зменшити:', 'Decrease:')} ${
                            localizedProd.name
                          }`}
                          onClick={() => setQuantity(product.id, quantity - 1)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] cursor-pointer"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="w-5 text-center text-xs font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`${t('Збільшити:', 'Increase:')} ${
                            localizedProd.name
                          }`}
                          onClick={() => addItem(product.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="w-20 text-right text-sm font-semibold tabular-nums text-[#568362] dark:text-[#82B38E]">
                        {formatPrice(lineTotalUah)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex flex-col justify-between gap-3 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-4 text-sm sm:flex-row sm:items-center">
              <span className="text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                {t('Усього позицій:', 'Total items:')}{' '}
                <strong className="text-[#222B24] dark:text-[#F1F5F1]">
                  {cartItems.length}
                </strong>{' '}
                ({totalItemsCount} {t('од.', 'pcs')})
              </span>
              <span className="font-serif text-xl font-semibold tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                {t('Разом у', 'Total at')} {localizedStore.name}:{' '}
                <span className="text-[#568362] dark:text-[#82B38E]">
                  {formatPrice(subtotalUah)}
                </span>
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/45 dark:bg-[#202A22]/60 p-6 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {plannedMatches > 0
              ? !planLoading && !planUnavailable && plannedGroceries.purchases.length === 0 && plannedGroceries.review.length === 0
                ? t(
                    'Виміряних запасів достатньо для обраних страв.',
                    'Your measured pantry stock covers the planned dishes.'
                  )
                : t('У кошику поки немає упаковок.', 'There are no packs in the basket yet.')
              : t(
                  'Додайте хоча б один рецепт до плану вище, щоб сформувати список покупок і підрахувати бюджет.',
                  'Add at least one recipe to your plan above to build your shopping list and calculate budget.'
                )}
          </div>
        )}
        </div>
      </ScrollReveal>
      {editor && (
        <MenuEntryDialog initial={editor} recipes={compatibleRecipes} weeklyBudget={weeklyBudget}
          estimateChange={(recipe, servings, draft) => withMenuConflicts(evaluateBudget([...selectionsForEdit, { recipe, servings, day: draft.day }]),
            resolvedEntries.filter(({ entry, conflict }) => conflict && entry.id !== editor.id).length)}
          onClose={() => setEditor(null)} onSave={async (draft) => {
          if (!await saveMenuEntry(draft)) return false;
          setEditor(null);
          return true;
        }} />
      )}
    </div>
  );
}
