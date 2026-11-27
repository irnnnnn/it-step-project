import { useEffect, useMemo, useRef, useState } from 'react';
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
import { getStoreProductByPantryId } from '@/src/data/supermarkets';
import { DIET_STYLES, KITCHEN_APPLIANCES, RECIPE_VIBES } from '@/src/data/planner';
import {
  calculateRecipeBuyCostUah,
  PLANNER_RECIPES,
  type PlannerRecipe,
} from '@/src/data/plannerRecipes';
import { useCart } from '@/src/context/CartContext';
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
import { SupermarketLogo } from '@/src/components/cook/SupermarketLogo';
import { cn } from '@/src/lib/utils';

const BUDGET_MIN = 1500;
const BUDGET_MAX = 15000;
const BUDGET_STEP = 100;
const BUDGET_PRESETS = [2000, 3500, 5000, 8000, 12000];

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
  const totalPeople = Math.max(1, diners.adults + diners.children);
  const perDay = Math.round(weeklyBudget / Math.max(1, daysCount));
  const perPerson = Math.round(weeklyBudget / totalPeople);

  return (
    <div className="mt-10 space-y-10">
      <div className="max-w-2xl">
        <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
          Твій бюджет на тиждень
        </h2>
        <p className="mt-2 text-[15px] text-[#5C695F]">
          Оберіть комфортну суму від 1 500 до 15 000 грн — ми підберемо рецепти під ваші продукти та сформуємо точний список докупки за цінами супермаркету.
        </p>
      </div>

      <div className="rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-6 sm:p-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
              Орієнтовний бюджет на тиждень
            </div>
            <div className="mt-2 font-serif text-4xl font-semibold tabular-nums text-[#222B24] sm:text-5xl">
              {weeklyBudget.toLocaleString('uk-UA')} ₴
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {BUDGET_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeBudget(preset)}
                className={cn(
                  'rounded-xl px-3.5 py-2 text-xs font-semibold tabular-nums transition-colors cursor-pointer',
                  weeklyBudget === preset
                    ? 'bg-[#568362] text-white'
                    : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
                )}
              >
                {preset.toLocaleString('uk-UA')} ₴
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8">
          <label htmlFor="weekly-budget-range" className="sr-only">
            Бюджет на тиждень у гривнях
          </label>
          <input
            id="weekly-budget-range"
            type="range"
            min={BUDGET_MIN}
            max={BUDGET_MAX}
            step={BUDGET_STEP}
            value={weeklyBudget}
            onChange={(e) => onChangeBudget(Number(e.target.value))}
            className="h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[#EDF4EE] accent-[#568362]"
          />
          <div className="mt-2.5 flex justify-between text-xs font-medium tabular-nums text-[#5C695F]">
            <span>{BUDGET_MIN.toLocaleString('uk-UA')} ₴</span>
            <span>8 250 ₴</span>
            <span>{BUDGET_MAX.toLocaleString('uk-UA')} ₴</span>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-[#E3EAE4] pt-6 sm:grid-cols-3">
          <div className="rounded-2xl bg-[#EDF4EE]/60 p-4">
            <div className="text-xs text-[#5C695F]">На один день готування</div>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#222B24]">
              ~{perDay.toLocaleString('uk-UA')} ₴
            </div>
          </div>

          <div className="rounded-2xl bg-[#EDF4EE]/60 p-4">
            <div className="text-xs text-[#5C695F]">На одну особу за тиждень</div>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#222B24]">
              ~{perPerson.toLocaleString('uk-UA')} ₴
            </div>
          </div>

          <div className="rounded-2xl bg-[#EDF4EE]/60 p-4">
            <div className="text-xs text-[#5C695F]">Уже є вдома продуктів</div>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#568362]">
              {pantryCount} позицій
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#4A584D] tabular-nums">
          Розрахунок для {diners.adults} дорослих і {diners.children} дітей · {daysCount} дн. · {mealsCount} прийоми їжі
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            className="bg-[#FDFCFA] hover:bg-[#FDFCFA]/80"
            onClick={onBack}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Назад</span>
          </Button>
          <Button type="button" size="lg" onClick={onCalculate}>
            <span>Підібрати рецепти і бюджет</span>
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
  const {
    cartItems,
    totalItemsCount,
    subtotalUah,
    addItem,
    setQuantity,
    setBulkItems,
  } = useCart();

  const [plannedRecipeIds, setPlannedRecipeIds] = useState<string[]>([]);
  const [recipeFilter, setRecipeFilter] = useState<RecipeFilterMode>('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const hasInitializedRef = useRef(false);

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

  // Helper: calculate deduplicated missing products needed for a set of recipes under the selected store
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

  // Auto-pick optimal recipes fitting within weeklyBudget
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
    if (selectedStore && !hasInitializedRef.current && matchedRecipes.length > 0) {
      hasInitializedRef.current = true;
      autoPickRecipesWithinBudget(selectedStore);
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
      const matchesTitle = recipe.title.toLowerCase().includes(q);
      const matchesIng = recipe.ingredients.some((i) =>
        i.name.toLowerCase().includes(q)
      );
      return matchesTitle || matchesIng;
    });
  }, [matchedRecipes, recipeFilter, plannedRecipeIds, recipeSearch]);

  if (!selectedStore) {
    return (
      <div className="mt-10 rounded-3xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/40 p-10 text-center">
        <Store className="mx-auto h-8 w-8 text-[#568362]" aria-hidden="true" />
        <p className="mt-3 font-serif text-xl font-medium text-[#222B24]">
          Спочатку оберіть супермаркет
        </p>
        <p className="mt-1.5 text-sm text-[#5C695F]">
          Поверніться на перший крок, щоб ми могли порахувати вартість продуктів, яких бракує, за цінами обраного магазину.
        </p>
        <div className="mt-6">
          <Button type="button" onClick={onGoToStoreStep}>
            Обрати супермаркет
          </Button>
        </div>
      </div>
    );
  }

  const remainingBudget = weeklyBudget - subtotalUah;
  const budgetProgressPct = Math.min(
    100,
    Math.round((subtotalUah / Math.max(1, weeklyBudget)) * 100)
  );
  const dietLabel =
    DIET_STYLES.find((d) => d.id === selectedDiet)?.label ?? 'Без обмежень';

  return (
    <div className="mt-10 space-y-12">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl bg-[#EDF4EE] p-6 sm:p-8 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Wallet className="h-5 w-5 text-[#568362]" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-semibold text-[#222B24]">
                Бюджет і вартість списку покупок
              </h2>
            </div>
            <SupermarketLogo id={selectedStore.id} />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-[#FDFCFA] p-4">
              <div className="text-xs text-[#5C695F]">Бюджет на тиждень</div>
              <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#222B24]">
                {weeklyBudget.toLocaleString('uk-UA')} ₴
              </div>
            </div>

            <div className="rounded-2xl bg-[#FDFCFA] p-4">
              <div className="text-xs text-[#5C695F]">
                Докупка в {selectedStore.name} ({totalItemsCount} шт.)
              </div>
              <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#568362]">
                {subtotalUah.toFixed(2).replace('.', ',')} ₴
              </div>
            </div>

            <div className="rounded-2xl bg-[#FDFCFA] p-4">
              <div className="text-xs text-[#5C695F]">
                {remainingBudget >= 0 ? 'Залишок бюджету' : 'Перевищення'}
              </div>
              <div
                className={cn(
                  'mt-1 font-serif text-2xl font-semibold tabular-nums',
                  remainingBudget >= 0 ? 'text-[#222B24]' : 'text-[#B94A3E]'
                )}
              >
                {Math.abs(remainingBudget).toFixed(2).replace('.', ',')} ₴
              </div>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex justify-between text-xs font-medium text-[#4A584D] tabular-nums">
              <span>Використано {budgetProgressPct}% від бюджету</span>
              <span>
                Удома є {selectedPantryIds.length} продуктів · Страв у плані:{' '}
                {plannedRecipeIds.length}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#FDFCFA]">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  remainingBudget >= 0 ? 'bg-[#568362]' : 'bg-[#B94A3E]'
                )}
                style={{ width: `${budgetProgressPct}%` }}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDFCFA] p-4">
            <p className="text-xs leading-relaxed text-[#5C695F]">
              Усі ціни продуктів розраховані за прайсом {selectedStore.name} і збігаються зі списком покупок.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => autoPickRecipesWithinBudget(selectedStore)}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Автопідбір під бюджет</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={onOpenShoppingList}
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                <span>Список покупок ({totalItemsCount})</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-6 sm:p-8 lg:col-span-5">
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#222B24]">
              Ваші параметри плану
            </h3>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] pb-2">
                <dt className="text-[#5C695F]">Магазин цін</dt>
                <dd className="font-semibold text-[#222B24]">{selectedStore.name}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] pb-2 tabular-nums">
                <dt className="text-[#5C695F]">Їстимуть</dt>
                <dd className="font-semibold text-[#222B24]">
                  {diners.adults} дор., {diners.children} діт. ({effectivePortions} порц.)
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] pb-2 tabular-nums">
                <dt className="text-[#5C695F]">Графік</dt>
                <dd className="font-semibold text-[#222B24]">
                  {selectedDays.length} дн. · {selectedMeals.length} прийоми
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] pb-2">
                <dt className="text-[#5C695F]">Стиль харчування</dt>
                <dd className="font-semibold text-[#568362]">{dietLabel}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] pb-2 tabular-nums">
                <dt className="text-[#5C695F]">Кухонна техніка</dt>
                <dd className="font-semibold text-[#222B24]">
                  {selectedAppliances.length} з {KITCHEN_APPLIANCES.length}
                </dd>
              </div>
              <div className="flex justify-between gap-4 tabular-nums">
                <dt className="text-[#5C695F]">Виключення</dt>
                <dd className="font-semibold text-[#222B24]">
                  {selectedAllergens.length} алергій · {selectedDislikes.length} нелюблених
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
              <span>Змінити продукти вдома</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBackToBudget}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Змінити бюджет</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Matched recipes with КБЖУ, cooking time, step-by-step instructions */}
      <div className="border-t border-[#E3EAE4] pt-10">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
              Підібрано з бази · {matchedRecipes.length} відповідних страв
            </div>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
              Рецепти під ваші продукти та бюджет
            </h3>
            <p className="mt-1.5 text-sm text-[#5C695F]">
              Усі рецепти враховують продукти вдома, алергії та дієту. Натисніть на страву для покрокової інструкції та КБЖУ або додайте її до тижневого плану.
            </p>
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C695F]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={recipeSearch}
              onChange={(e) => setRecipeSearch(e.target.value)}
              placeholder="Пошук страви чи інгредієнта..."
              aria-label="Пошук у підібраних рецептах"
              className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] pl-10 pr-4 text-sm text-[#222B24] placeholder:text-[#768479] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Усі підходящі (${matchedRecipes.length})` },
                { id: 'planned', label: `У плані (${plannedRecipeIds.length})` },
                { id: 'pantry_best', label: 'З моїх продуктів удома' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRecipeFilter(tab.id)}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer tabular-nums',
                  recipeFilter === tab.id
                    ? 'bg-[#568362] text-white'
                    : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {selectedVibes.length > 0 && (
            <div className="text-xs font-medium text-[#568362]">
              Формат:{' '}
              {selectedVibes
                .map((id) => RECIPE_VIBES.find((v) => v.id === id)?.label)
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>

        {displayedRecipes.length > 0 ? (
          <div className="mt-7 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {displayedRecipes.map(({ recipe, pantryHits, estimatedBuyUah }) => {
              const isPlanned = plannedRecipeIds.includes(recipe.id);
              return (
                <article
                  key={recipe.id}
                  className={cn(
                    'group flex flex-col justify-between rounded-3xl border p-4 transition-colors',
                    isPlanned
                      ? 'border-[#568362] bg-[#EDF4EE]/45'
                      : 'border-[#E3EAE4] bg-[#FDFCFA]'
                  )}
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectRecipe(recipe)}
                      className="block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                    >
                      <FoodImage
                        src={recipe.imageSrc}
                        alt={recipe.imageAlt}
                        aspectClassName="aspect-[4/3]"
                      />

                      <div className="pt-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold tracking-wider text-[#568362] uppercase">
                          <span>{recipe.category}</span>
                          <span className="normal-case font-medium text-[#5C695F] tabular-nums">
                            {pantryHits > 0
                              ? `Є вдома: ${pantryHits} з ${recipe.ingredients.length}`
                              : 'Усе потрібно докупити'}
                          </span>
                        </div>

                        <h4 className="mt-1.5 font-serif text-xl font-semibold text-[#222B24] transition-colors group-hover:text-[#568362]">
                          {recipe.title}
                        </h4>

                        <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F]">
                          {recipe.shortDescription}
                        </p>
                      </div>
                    </button>

                    <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#5C695F] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                        <span>{recipe.cookingTimeMinutes} хв</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                        <span>{effectivePortions} порц.</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                        <span>{recipe.nutrition.kcal} ккал</span>
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs text-[#5C695F] tabular-nums">
                      КБЖУ: Б {recipe.nutrition.proteinG} г · Ж {recipe.nutrition.fatG} г · В {recipe.nutrition.carbsG} г
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E3EAE4] pt-3.5">
                    <button
                      type="button"
                      onClick={() => onSelectRecipe(recipe)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#568362] hover:text-[#487253] cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Інструкція</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleRecipeInPlan(recipe)}
                      aria-pressed={isPlanned}
                      className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer tabular-nums',
                        isPlanned
                          ? 'bg-[#568362] text-white hover:bg-[#487253]'
                          : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
                      )}
                    >
                      {isPlanned ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>У плані</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {estimatedBuyUah > 0
                              ? `У план (~${estimatedBuyUah.toFixed(0)} ₴)`
                              : 'У план (0 ₴)'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/45 p-8 text-center">
            <ShoppingBag className="mx-auto h-7 w-7 text-[#568362]" aria-hidden="true" />
            <p className="mt-3 font-serif text-xl font-medium text-[#222B24]">
              За заданими критеріями рецептів не знайдено
            </p>
            <p className="mt-1.5 text-sm text-[#5C695F]">
              Спробуйте переключити фільтр на «Усі підходящі» або очистити рядок пошуку.
            </p>
          </div>
        )}
      </div>

      {/* Concise calculated grocery list strictly derived from planned recipes */}
      <div className="border-t border-[#E3EAE4] pt-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
              Розрахунок під ваш план · Ціни {selectedStore.name}
            </div>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-[#222B24]">
              Що потрібно докупити до обраних страв
            </h3>
            <p className="mt-1 text-sm text-[#5C695F]">
              Продукти, які ви вже відмітили вдома, виключені. Загальна сума точно збігається з бюджетом і розділом «Список покупок».
            </p>
          </div>

          <Button type="button" variant="secondary" onClick={onOpenShoppingList}>
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            <span>Перейти до списку покупок</span>
          </Button>
        </div>

        {cartItems.length > 0 ? (
          <div className="mt-6 rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-5 sm:p-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cartItems.map(({ product, quantity, lineTotalUah }) => (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/45 p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-[#222B24]">
                      {product.name}
                    </div>
                    <div className="text-xs text-[#5C695F] tabular-nums">
                      {product.unit} · {product.priceUah.toFixed(2).replace('.', ',')} ₴
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="flex items-center gap-1 rounded-lg border border-[#E3EAE4] bg-[#FDFCFA] p-0.5">
                      <button
                        type="button"
                        aria-label={`Зменшити: ${product.name}`}
                        onClick={() => setQuantity(product.id, quantity - 1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#222B24] hover:bg-[#EDF4EE] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="w-5 text-center text-xs font-semibold tabular-nums text-[#222B24]">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Збільшити: ${product.name}`}
                        onClick={() => addItem(product.id)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#222B24] hover:bg-[#EDF4EE] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>

                    <span className="w-16 text-right text-sm font-semibold tabular-nums text-[#568362]">
                      {lineTotalUah.toFixed(2).replace('.', ',')} ₴
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-col justify-between gap-3 border-t border-[#E3EAE4] pt-4 text-sm sm:flex-row sm:items-center">
              <span className="text-[#5C695F] tabular-nums">
                Усього позицій: <strong className="text-[#222B24]">{cartItems.length}</strong> ({totalItemsCount} од.)
              </span>
              <span className="font-serif text-xl font-semibold tabular-nums text-[#222B24]">
                Разом у {selectedStore.name}:{' '}
                <span className="text-[#568362]">
                  {subtotalUah.toFixed(2).replace('.', ',')} ₴
                </span>
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/45 p-6 text-sm text-[#5C695F]">
            {plannedRecipeIds.length > 0
              ? 'Чудово! Усі необхідні продукти для обраних страв вже є у вас вдома — докупка не потрібна (0,00 ₴).'
              : 'Додайте хоча б один рецепт до плану вище, щоб сформувати список покупок і підрахувати бюджет.'}
          </div>
        )}
      </div>
    </div>
  );
}
