import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import { PRODUCT_CATEGORIES } from '@/src/data/supermarkets';
import { DIET_STYLES, KITCHEN_APPLIANCES, RECIPE_VIBES } from '@/src/data/planner';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import type { DemoRecipe } from '@/src/types/navigation';
import type {
  AllergenId,
  DietStyleId,
  DinersState,
  DislikedFoodId,
  KitchenApplianceId,
  MealTypeId,
  ProductCategory,
  RecipeVibeId,
  SupermarketInfo,
  SupermarketProduct,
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
          Оберіть комфортну суму від 1 500 до 15 000 грн — ми підберемо продукти в супермаркеті та рецепти з урахуванням того, що вже є вдома.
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
            <span>Підрахувати бюджет і рецепти</span>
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
  selectedProductIds: string[];
  onToggleProduct: (id: string) => void;
  onAutoPickWithinBudget: (ids: string[]) => void;
  onSelectRecipe: (recipe: DemoRecipe) => void;
  onGoToStoreStep: () => void;
  onBackToBudget: () => void;
}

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
  selectedProductIds,
  onToggleProduct,
  onAutoPickWithinBudget,
  onSelectRecipe,
  onGoToStoreStep,
  onBackToBudget,
}: SummaryStepProps) {
  const [activeCategory, setActiveCategory] = useState<ProductCategory>('Усі');
  const [searchQuery, setSearchQuery] = useState('');

  const effectivePortions = Math.max(
    1,
    Math.round(diners.adults + diners.children * 0.6)
  );

  // Filter recipes by allergens, dislikes, diet style, and rank by pantry & vibes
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

      return {
        recipe,
        pantryHits,
        score: pantryHits * 3 + vibeHits * 2 + mealHits * 2 + applianceHits,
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
  ]);

  // Eligible store products (excluding allergens & items already at home)
  const storeProducts = useMemo(() => {
    if (!selectedStore) return [];
    return selectedStore.products.filter((product) => {
      const hasAllergen = product.allergens?.some((a) =>
        selectedAllergens.includes(a)
      );
      if (hasAllergen) return false;
      return true;
    });
  }, [selectedStore, selectedAllergens]);

  // Auto-recommended basket items needed for matched recipes & fitting under weeklyBudget
  const recommendedProducts = useMemo(() => {
    const neededPantryIds = new Set<string>();
    matchedRecipes.slice(0, 4).forEach(({ recipe }) => {
      recipe.pantryIds.forEach((pid) => {
        if (!selectedPantryIds.includes(pid)) {
          neededPantryIds.add(pid);
        }
      });
    });

    const candidates = storeProducts.filter(
      (p) => !p.pantryMatchId || !selectedPantryIds.includes(p.pantryMatchId)
    );

    const prioritized = [...candidates].sort((a, b) => {
      const aNeeded = a.pantryMatchId && neededPantryIds.has(a.pantryMatchId) ? 1 : 0;
      const bNeeded = b.pantryMatchId && neededPantryIds.has(b.pantryMatchId) ? 1 : 0;
      if (aNeeded !== bNeeded) return bNeeded - aNeeded;
      return a.priceUah - b.priceUah;
    });

    const picked: SupermarketProduct[] = [];
    let runningTotal = 0;
    for (const item of prioritized) {
      if (runningTotal + item.priceUah <= weeklyBudget) {
        picked.push(item);
        runningTotal += item.priceUah;
      }
    }
    return picked;
  }, [storeProducts, matchedRecipes, selectedPantryIds, weeklyBudget]);

  const activeProductIds =
    selectedProductIds.length > 0
      ? selectedProductIds
      : recommendedProducts.map((p) => p.id);

  const basketProducts = useMemo(
    () =>
      storeProducts.filter((product) => activeProductIds.includes(product.id)),
    [storeProducts, activeProductIds]
  );

  const basketTotalUah = useMemo(
    () => basketProducts.reduce((sum, item) => sum + item.priceUah, 0),
    [basketProducts]
  );

  const remainingBudget = weeklyBudget - basketTotalUah;
  const budgetProgressPct = Math.min(
    100,
    Math.round((basketTotalUah / Math.max(1, weeklyBudget)) * 100)
  );

  const filteredCatalog = useMemo(() => {
    return storeProducts.filter((product) => {
      const matchesCat =
        activeCategory === 'Усі' || product.category === activeCategory;
      const matchesSearch = product.name
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [storeProducts, activeCategory, searchQuery]);

  if (!selectedStore) {
    return (
      <div className="mt-10 rounded-3xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/40 p-10 text-center">
        <Store className="mx-auto h-8 w-8 text-[#568362]" aria-hidden="true" />
        <p className="mt-3 font-serif text-xl font-medium text-[#222B24]">
          Спочатку оберіть супермаркет
        </p>
        <p className="mt-1.5 text-sm text-[#5C695F]">
          Поверніться на перший крок, щоб ми могли підтягнути ціни та сформувати кошик під ваш бюджет.
        </p>
        <div className="mt-6">
          <Button type="button" onClick={onGoToStoreStep}>
            Обрати супермаркет
          </Button>
        </div>
      </div>
    );
  }

  const dietLabel =
    DIET_STYLES.find((d) => d.id === selectedDiet)?.label ?? 'Без обмежень';

  const handleToggle = (id: string) => {
    if (selectedProductIds.length === 0) {
      const initialIds = recommendedProducts.map((p) => p.id);
      const next = initialIds.includes(id)
        ? initialIds.filter((item) => item !== id)
        : [...initialIds, id];
      onAutoPickWithinBudget(next);
      return;
    }
    onToggleProduct(id);
  };

  return (
    <div className="mt-10 space-y-12">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl bg-[#EDF4EE] p-6 sm:p-8 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Wallet className="h-5 w-5 text-[#568362]" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-semibold text-[#222B24]">
                Підрахунок бюджету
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
              <div className="text-xs text-[#5C695F]">Кошик ({basketProducts.length} поз.)</div>
              <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#568362]">
                {basketTotalUah.toFixed(2).replace('.', ',')} ₴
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
              <span>Враховано {selectedPantryIds.length} продуктів удома</span>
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
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-6 sm:p-8 lg:col-span-5">
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#222B24]">
              Ваші параметри плану
            </h3>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4 border-b border-[#E3EAE4] pb-2">
                <dt className="text-[#5C695F]">Магазин</dt>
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

          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onBackToBudget}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Змінити бюджет</span>
            </Button>
            {selectedProductIds.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onAutoPickWithinBudget([])}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Автопідбір під бюджет</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-[#E3EAE4] pt-10">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
              Асортимент {selectedStore.name} · Підібрано під бюджет
            </div>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
              Продукти, які варто докупити
            </h3>
            <p className="mt-1 text-sm text-[#5C695F]">
              Продукти, які ви вже відмітили вдома, виключені автоматично. Ви можете додати чи прибрати будь-яку позицію.
            </p>
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C695F]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Пошук у магазині..."
              aria-label="Пошук продукту в підсумковому списку"
              className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] pl-10 pr-4 text-sm text-[#222B24] placeholder:text-[#768479] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {PRODUCT_CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                  isActive
                    ? 'bg-[#568362] text-white'
                    : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
                )}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCatalog.map((product) => {
            const isSelected = activeProductIds.includes(product.id);
            const isAlreadyHome =
              Boolean(product.pantryMatchId) &&
              selectedPantryIds.includes(product.pantryMatchId!);

            return (
              <div
                key={product.id}
                className={cn(
                  'flex items-center justify-between gap-4 rounded-2xl border p-4 transition-colors duration-200',
                  isSelected
                    ? 'border-[#568362] bg-[#EDF4EE]/75'
                    : 'border-[#E3EAE4] bg-[#FDFCFA]'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#5C695F]">
                    {product.category} · {product.unit}
                    {isAlreadyHome && ' · Є вдома'}
                  </div>
                  <div className="mt-1 truncate font-medium text-[#222B24]">
                    {product.name}
                  </div>
                  <div className="mt-1.5 text-base font-semibold tabular-nums text-[#568362]">
                    {product.priceUah.toFixed(2).replace('.', ',')} ₴
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggle(product.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    isSelected
                      ? 'bg-[#568362] text-white hover:bg-[#487253]'
                      : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
                  )}
                >
                  {isSelected ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>У кошику</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Додати</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[#E3EAE4] pt-10">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h3 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
              Підібрані рецепти з обраними продуктами
            </h3>
            <p className="mt-1.5 text-sm text-[#5C695F]">
              Усі рецепти враховують ваші алергії, стиль харчування ({dietLabel.toLowerCase()}) та наявні продукти вдома. Натисніть для покрокової інструкції.
            </p>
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

        {matchedRecipes.length > 0 ? (
          <div className="mt-7 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {matchedRecipes.map(({ recipe, pantryHits }) => (
              <article key={recipe.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => onSelectRecipe(recipe)}
                  className="block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-2xl"
                >
                  <FoodImage
                    src={recipe.imageSrc}
                    alt={recipe.imageAlt}
                    aspectClassName="aspect-[4/3]"
                  />

                  <div className="pt-4">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold tracking-wider text-[#568362] uppercase">
                      <span>{recipe.category}</span>
                      {pantryHits > 0 && (
                        <span className="normal-case font-medium text-[#5C695F] tabular-nums">
                          Вдома є {pantryHits} з {recipe.pantryIds.length} інгр.
                        </span>
                      )}
                    </div>

                    <h4 className="mt-1.5 font-serif text-xl font-semibold text-[#222B24] transition-colors group-hover:text-[#568362]">
                      {recipe.title}
                    </h4>

                    <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F]">
                      {recipe.shortDescription}
                    </p>

                    <div className="mt-4 flex items-center justify-between border-t border-[#E3EAE4] pt-3 text-xs font-medium text-[#5C695F] tabular-nums">
                      <span className="inline-flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                          <span>{recipe.cookingTimeMinutes} хв</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                          <span>на {effectivePortions} порц.</span>
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 font-semibold text-[#568362]">
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Покроковий рецепт</span>
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/45 p-8 text-center">
            <ShoppingBag className="mx-auto h-7 w-7 text-[#568362]" aria-hidden="true" />
            <p className="mt-3 font-serif text-xl font-medium text-[#222B24]">
              За сукупністю обмежень точних збігів не знайдено
            </p>
            <p className="mt-1.5 text-sm text-[#5C695F]">
              Спробуйте пом’якшити список нелюблених продуктів або обрати «Без обмежень» у стилі харчування.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
