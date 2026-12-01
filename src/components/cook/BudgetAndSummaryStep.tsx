import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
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
import { getStoreProductByPantryId } from '@/src/data/supermarkets';
import { BUDGET_MAX, BUDGET_MIN, DIET_STYLES, KITCHEN_APPLIANCES, RECIPE_VIBES } from '@/src/data/planner';
import {
  calculateRecipeBuyCostUah,
  PLANNER_RECIPES,
  type PlannerRecipe,
} from '@/src/data/plannerRecipes';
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
import type { DemoRecipe } from '@/src/types/navigation';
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
import { cn } from '@/src/lib/utils';

const BUDGET_STEP = 100;
const BUDGET_PRESETS = [2000, 3500, 5000, 8000, 12000];
const CURRENT_RECIPE_IDS = new Set(PLANNER_RECIPES.map(({ id }) => id));

interface BudgetStepProps {
  weeklyBudget: number;
  onChangeBudget: (value: number) => void;
  diners: DinersState;
  daysCount: number;
  mealsCount: number;
  pantryCount: number;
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
          {t(
            'Оберіть комфортну суму від 1 500 до 15 000 грн — ми підберемо рецепти під ваші продукти та сформуємо точний список докупки за цінами супермаркету.',
            'Choose a comfortable weekly budget from 1,500 to 15,000 UAH — we will match recipes to your pantry and build an exact store list.'
          )}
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
              {(8250).toLocaleString(locale)} {currency}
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
              {pantryCount} {t('позицій', 'items')}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#4A584D] dark:text-[#A9B8AC] tabular-nums">
          {language === 'uk'
            ? `Розрахунок для ${diners.adults} дорослих і ${diners.children} дітей · ${daysCount} дн. · ${mealsCount} прийоми їжі`
            : `Calculated for ${diners.adults} adults & ${diners.children} children · ${daysCount} days · ${mealsCount} meal types`}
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
          <Button type="button" size="lg" className="cta-header-btn" onClick={onCalculate}>
            <span>{t('Підібрати рецепти і бюджет', 'Match recipes & budget')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
  selectedPantryIds: string[];
  weeklyBudget: number;
  onSelectRecipe: (recipe: DemoRecipe) => void;
  onGoToStoreStep: () => void;
  onBackToBudget: () => void;
  onBackToPantry: () => void;
  onOpenShoppingList: () => void;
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
  selectedPantryIds,
  weeklyBudget,
  onSelectRecipe,
  onGoToStoreStep,
  onBackToBudget,
  onBackToPantry,
  onOpenShoppingList,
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
    addItem,
    setQuantity,
    setBulkItems,
  } = useCart();

  const {
    plannedRecipeIds,
    setPlannedRecipeIds,
    hasInitializedPlan,
    setHasInitializedPlan,
  } = usePlanner();
  const [recipeFilter, setRecipeFilter] = useState<RecipeFilterMode>('all');
  const [recipeSearch, setRecipeSearch] = useState('');

  const effectivePortions = Math.max(
    1,
    Math.round(diners.adults + diners.children * 0.6)
  );

  // Filter & rank recipes based on pantry items, allergies, dislikes, diet, vibes, meals, appliances
  const matchedRecipes = useMemo(() => {
    const scored = PLANNER_RECIPES.filter((recipe) => {
      const hasBlockedAllergen = recipe.allergens.some((a) =>
        selectedAllergens.includes(a)
      );
      if (hasBlockedAllergen) return false;

      const hasDisliked = recipe.dislikableIngredients.some((d) =>
        selectedDislikes.includes(d)
      );
      if (hasDisliked) return false;

      if (
        selectedDiet !== 'no_limits' &&
        !recipe.diets.includes(selectedDiet)
      ) {
        return false;
      }

      return true;
    }).map((recipe) => {
      const pantryHits = recipe.pantryIds.filter((id) =>
        selectedPantryIds.includes(id)
      ).length;
      const vibeHits = recipe.vibes.filter((v) =>
        selectedVibes.includes(v)
      ).length;
      const mealHits = recipe.meals.filter((m) =>
        selectedMeals.includes(m)
      ).length;
      const applianceHits = recipe.appliances.filter((a) =>
        selectedAppliances.includes(a)
      ).length;

      const { missingPantryIds, estimatedBuyUah } = calculateRecipeBuyCostUah(
        recipe,
        selectedPantryIds,
        selectedStore
      );

      return {
        recipe,
        pantryHits,
        missingPantryIds,
        estimatedBuyUah,
        score:
          pantryHits * 4 +
          vibeHits * 2 +
          mealHits * 3 +
          applianceHits * 2 -
          estimatedBuyUah * 0.005,
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored;
  }, [
    selectedAllergens,
    selectedDislikes,
    selectedDiet,
    selectedPantryIds,
    selectedVibes,
    selectedMeals,
    selectedAppliances,
    selectedStore,
  ]);

  const syncShoppingListFromRecipes = (
    recipeIds: string[],
    store: SupermarketInfo | null
  ) => {
    if (!store) return;
    const neededProductIds = new Set<string>();
    const selectedSet = new Set(recipeIds);

    PLANNER_RECIPES.forEach((recipe) => {
      if (!selectedSet.has(recipe.id)) return;
      recipe.ingredients.forEach((ing) => {
        if (!ing.pantryId || selectedPantryIds.includes(ing.pantryId)) return;
        const storeProd = getStoreProductByPantryId(store, ing.pantryId);
        if (storeProd) {
          neededProductIds.add(storeProd.id);
        }
      });
    });

    setBulkItems(Array.from(neededProductIds));
  };

  const autoPickRecipesWithinBudget = (store: SupermarketInfo | null) => {
    const targetCount = Math.min(
      Math.max(3, selectedDays.length),
      matchedRecipes.length
    );

    const chosenIds: string[] = [];
    const accumulatedProductIds = new Set<string>();
    let accumulatedCost = 0;

    for (const item of matchedRecipes) {
      if (chosenIds.length >= targetCount) break;
      let marginalCost = 0;
      const candidateProductIds: string[] = [];

      if (store) {
        item.missingPantryIds.forEach((pid) => {
          const prod = getStoreProductByPantryId(store, pid);
          if (prod && !accumulatedProductIds.has(prod.id)) {
            candidateProductIds.push(prod.id);
            marginalCost += prod.priceUah;
          }
        });
      }

      if (accumulatedCost + marginalCost <= weeklyBudget || chosenIds.length === 0) {
        chosenIds.push(item.recipe.id);
        candidateProductIds.forEach((id) => accumulatedProductIds.add(id));
        accumulatedCost += marginalCost;
      }
    }

    setPlannedRecipeIds(chosenIds);
    syncShoppingListFromRecipes(chosenIds, store);
  };

  useEffect(() => {
    if (selectedStore && !hasInitializedPlan && matchedRecipes.length > 0) {
      setHasInitializedPlan(true);
      autoPickRecipesWithinBudget(selectedStore);
      return;
    }

    const availableRecipeIds = plannedRecipeIds.filter((id) => CURRENT_RECIPE_IDS.has(id));
    if (availableRecipeIds.length !== plannedRecipeIds.length) {
      setPlannedRecipeIds(availableRecipeIds);
    }
  });

  const handleToggleRecipeInPlan = (recipe: PlannerRecipe) => {
    const nextIds = plannedRecipeIds.includes(recipe.id)
      ? plannedRecipeIds.filter((id) => id !== recipe.id)
      : [...plannedRecipeIds, recipe.id];
    setPlannedRecipeIds(nextIds);
    syncShoppingListFromRecipes(nextIds, selectedStore);
  };

  const displayedRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return matchedRecipes.filter(({ recipe, pantryHits }) => {
      if (recipeFilter === 'planned' && !plannedRecipeIds.includes(recipe.id)) {
        return false;
      }
      if (recipeFilter === 'pantry_best' && pantryHits === 0) {
        return false;
      }
      if (!q) return true;
      const localized = localizeRecipe(recipe, 'en');
      const matchesTitle =
        recipe.title.toLowerCase().includes(q) ||
        localized.title.toLowerCase().includes(q);
      const matchesIng =
        recipe.ingredients.some((i) => i.name.toLowerCase().includes(q)) ||
        localized.ingredients.some((i) => i.name.toLowerCase().includes(q));
      return matchesTitle || matchesIng;
    });
  }, [matchedRecipes, recipeFilter, plannedRecipeIds, recipeSearch]);

  if (!selectedStore) {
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
  const remainingBudget = weeklyBudget - subtotalUah;
  const budgetProgressPct = Math.min(
    100,
    Math.round((subtotalUah / Math.max(1, weeklyBudget)) * 100)
  );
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
                {formatPrice(subtotalUah)}
              </div>
            </div>

            <div className="rounded-2xl bg-[#FDFCFA] dark:bg-[#181F1A] p-4">
              <div className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {remainingBudget >= 0
                  ? t('Залишок бюджету', 'Remaining budget')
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
                {language === 'uk'
                  ? `Використано ${budgetProgressPct}% від бюджету`
                  : `${budgetProgressPct}% of weekly budget used`}
              </span>
              <span>
                {language === 'uk'
                  ? `Удома є ${selectedPantryIds.length} продуктів · Страв у плані: ${plannedRecipeIds.length}`
                  : `At home: ${selectedPantryIds.length} items · Planned dishes: ${plannedRecipeIds.length}`}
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
                style={{ width: `${budgetProgressPct}%` }}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDFCFA] dark:bg-[#181F1A] p-4">
            <p className="text-xs leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
              {language === 'uk'
                ? `Усі ціни продуктів розраховані за прайсом ${localizedStore.name} і збігаються зі списком покупок.`
                : `All item prices use ${localizedStore.name} retail rates and stay synced with your Shopping List.`}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => autoPickRecipesWithinBudget(selectedStore)}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{t('Автопідбір під бюджет', 'Auto-fit to budget')}</span>
              </Button>
              <Button type="button" size="sm" onClick={onOpenShoppingList}>
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                <span>
                  {t('Список покупок', 'Shopping list')} ({totalItemsCount})
                </span>
              </Button>
            </div>
          </div>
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBackToBudget}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('Змінити бюджет', 'Edit budget')}</span>
            </Button>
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
                'Усі рецепти враховують продукти вдома, алергії та дієту. Натисніть на страву для покрокової інструкції та КБЖУ або додайте її до тижневого плану.',
                'All dishes respect your pantry, allergies, and diet. Click any dish for step-by-step instructions & macros or add it to your weekly plan.'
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
                    `У плані (${plannedRecipeIds.length})`,
                    `In plan (${plannedRecipeIds.length})`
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
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer tabular-nums',
                  recipeFilter === tab.id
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
        </div>
        </ScrollReveal>

        {displayedRecipes.length > 0 ? (
          <div className="mt-7 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {displayedRecipes.map(({ recipe, pantryHits, estimatedBuyUah }, index) => {
              const isPlanned = plannedRecipeIds.includes(recipe.id);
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
                      'group flex w-full flex-col justify-between rounded-3xl border p-4 transition-colors',
                      isPlanned
                        ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE]/45 dark:bg-[#202A22]/85'
                        : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A]'
                    )}
                  >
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
                          <span className="normal-case font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                            {pantryHits > 0
                              ? language === 'uk'
                                ? `Є вдома: ${pantryHits} з ${recipe.pantryIds.length}`
                                : `At home: ${pantryHits} of ${recipe.pantryIds.length}`
                              : t('Усе потрібно докупити', 'Needs store run')}
                          </span>
                        </div>

                        <h4 className="mt-1.5 font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1] transition-colors group-hover:text-[#568362] dark:group-hover:text-[#82B38E]">
                          {localized.title}
                        </h4>

                        <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                          {localized.shortDescription}
                        </p>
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
                          {localized.nutrition.kcal} {t('ккал', 'kcal')}
                        </span>
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      {language === 'uk'
                        ? `КБЖУ: Б ${localized.nutrition.proteinG} г · Ж ${localized.nutrition.fatG} г · В ${localized.nutrition.carbsG} г`
                        : `Macros: P ${localized.nutrition.proteinG} g · F ${localized.nutrition.fatG} g · C ${localized.nutrition.carbsG} g`}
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
                      onClick={() => handleToggleRecipeInPlan(recipe)}
                      aria-pressed={isPlanned}
                      className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-all duration-200 active:scale-95 cursor-pointer tabular-nums',
                        isPlanned
                          ? 'bg-[#568362] dark:bg-[#639470] text-white hover:bg-[#487253] dark:hover:bg-[#74A681]'
                          : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
                      )}
                    >
                      {isPlanned ? (
                        <>
                          <Check className="step-check-pop h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('У плані', 'Planned')}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {estimatedBuyUah > 0
                              ? language === 'uk'
                                ? `У план (~${estimatedBuyUah.toFixed(0)} ₴)`
                                : `Add (~${estimatedBuyUah.toFixed(0)} UAH)`
                              : t('У план (0 ₴)', 'Add (0 UAH)')}
                          </span>
                        </>
                      )}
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
                {t(
                  'За заданими критеріями рецептів не знайдено',
                  'No recipes match these filters'
                )}
              </p>
              <p className="mt-1.5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {t(
                  'Спробуйте переключити фільтр на «Усі підходящі» або очистити рядок пошуку.',
                  'Try switching back to “All matched” or clearing the search box.'
                )}
              </p>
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
                'У сумі враховані лише відсутні продукти. Ціни з одеських каталогів мають посилання на джерело, решту позначено як довідкові оцінки.',
                'The total covers missing ingredients. Odesa catalog prices link to their sources. Other prices are marked as reference estimates.'
              )}
            </p>
          </div>

          <Button type="button" variant="secondary" onClick={onOpenShoppingList}>
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            <span>{t('Перейти до списку покупок', 'Go to shopping list')}</span>
          </Button>
        </div>

        {cartItems.length > 0 ? (
          <div className="mt-6 rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-5 sm:p-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cartItems.map(({ product, quantity, lineTotalUah }) => {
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
                      <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                        <ProductPriceSource source={product.priceSource} />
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
            {plannedRecipeIds.length > 0
              ? t(
                  'Чудово! Усі необхідні продукти для обраних страв вже є у вас вдома — докупка не потрібна (0,00 ₴).',
                  'Great! Every ingredient for your planned dishes is already at home — no extra purchases needed.'
                )
              : t(
                  'Додайте хоча б один рецепт до плану вище, щоб сформувати список покупок і підрахувати бюджет.',
                  'Add at least one recipe to your plan above to build your shopping list and calculate budget.'
                )}
          </div>
        )}
        </div>
      </ScrollReveal>
    </div>
  );
}
