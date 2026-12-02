import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock,
  Flame,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { DIET_STYLES } from '@/src/data/planner';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import {
  CATEGORY_EN,
  localizeDiet,
  localizeRecipe,
  SUPERMARKET_META_EN,
} from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute, DemoRecipe } from '@/src/types/navigation';
import type { DietStyleId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { RecipeCard } from '@/src/components/recipes/RecipeCard';
import { PantryMatchBadge, RecipeShoppingEstimate } from '@/src/components/recipes/RecipeMatchDetails';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { formatServings } from '@/src/lib/recipePortions';
import { compareRecipeMatches, getCompatibleRecipe, getRecipeMatch, isCompatibleDiet } from '@/src/lib/recipeMatching';
import { cn } from '@/src/lib/utils';

type MealFilter = 'Усі' | 'Сніданок' | 'Обід' | 'Вечеря' | 'Перекус';

const MEAL_FILTERS: MealFilter[] = [
  'Усі',
  'Сніданок',
  'Обід',
  'Вечеря',
  'Перекус',
];
const RECIPE_PAGE_SIZE = 24;

interface RecipesPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function RecipesPage({ onNavigate }: RecipesPageProps) {
  const { language, t } = useSettings();
  const { pantryStock, selectedStore } = useCart();
  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances, setActiveStep } = usePlanner();
  const priceStore = selectedStore ?? SUPERMARKETS[0];
  const priceStoreName = language === 'uk' ? priceStore.name : SUPERMARKET_META_EN[priceStore.id].name;
  const [mealFilter, setMealFilter] = useState<MealFilter>('Усі');
  const [dietFilter, setDietFilter] = useState<DietStyleId>('no_limits');
  const [sortByPantry, setSortByPantry] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(RECIPE_PAGE_SIZE);
  const [activeRecipe, setActiveRecipe] = useState<DemoRecipe | null>(null);

  const getFilterLabel = (cat: MealFilter) => {
    if (language === 'uk') return cat;
    if (cat === 'Усі') return 'All';
    return CATEGORY_EN[cat];
  };

  const localizedDiets = DIET_STYLES.map((d) => localizeDiet(d, language));

  const { filteredRecipes, blockedByPreferences } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const restrictions = {
      selectedAllergens,
      selectedDislikes,
      selectedDiet,
      selectedAppliances: hasSelectedAppliances ? selectedAppliances : undefined,
    };

    const candidates = PLANNER_RECIPES.filter((recipe) => {
      if (mealFilter !== 'Усі' && recipe.category !== mealFilter) {
        return false;
      }
      if (!isCompatibleDiet(recipe, dietFilter)) {
        return false;
      }
      if (!q) return true;
      const enRecipe = recipe.english;
      const inTitle =
        recipe.title.toLowerCase().includes(q) ||
        enRecipe.title.toLowerCase().includes(q);
      const inDesc =
        recipe.shortDescription.toLowerCase().includes(q) ||
        enRecipe.shortDescription.toLowerCase().includes(q);
      const inIng =
        recipe.ingredients.some((i) => i.name.toLowerCase().includes(q)) ||
        enRecipe.ingredients.some((i) => i.name.toLowerCase().includes(q));
      return inTitle || inDesc || inIng;
    });
    const list = candidates.flatMap((recipe) => {
      const compatible = getCompatibleRecipe(recipe, restrictions);
      return compatible ? [getRecipeMatch(compatible, recipe.baseServings, pantryStock, priceStore)] : [];
    });
    list.sort(sortByPantry ? compareRecipeMatches : (a, b) =>
      a.recipe.cookingTimeMinutes - b.recipe.cookingTimeMinutes || compareRecipeMatches(a, b)
    );
    return { filteredRecipes: list, blockedByPreferences: candidates.length > 0 && list.length === 0 };
  }, [mealFilter, dietFilter, sortByPantry, searchQuery, pantryStock, priceStore,
    selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances]);

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-7 sm:flex-row sm:items-end">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC] transition-colors hover:text-[#568362] dark:hover:text-[#82B38E] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('На головну', 'Back to Home')}</span>
          </button>

          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl">
            {t('База рецептів', 'Recipe Catalog')}
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Добірка страв із КБЖУ та покроковими інструкціями. Підбір враховує кількість продуктів у ваших запасах.',
              'Browse recipes with nutrition and step-by-step instructions. Matching uses the quantities in your pantry.'
            )}
          </p>
        </div>

        <Button
          type="button"
          className="cta-header-btn"
          onClick={() => onNavigate('/cook')}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{t('Підібрати під бюджет', 'Plan with budget')}</span>
        </Button>
      </div>

      <div className="mt-8 space-y-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            {MEAL_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setMealFilter(cat);
                  setVisibleCount(RECIPE_PAGE_SIZE);
                }}
                aria-pressed={mealFilter === cat}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                  mealFilter === cat
                    ? 'bg-[#568362] dark:bg-[#639470] text-white'
                    : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
                )}
              >
                {getFilterLabel(cat)}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C695F] dark:text-[#A9B8AC]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(RECIPE_PAGE_SIZE);
              }}
              placeholder={t(
                'Пошук за стравою чи продуктом...',
                'Search by dish or ingredient...'
              )}
              aria-label={t('Пошук рецептів', 'Search recipes')}
              className="h-11 w-full rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] pl-10 pr-4 text-sm text-[#222B24] dark:text-[#F1F5F1] placeholder:text-[#768479] dark:placeholder:text-[#839387] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3EAE4] dark:border-[#2A372D] pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-[#5C695F] dark:text-[#A9B8AC]">
              {t('Харчування:', 'Diet:')}
            </span>
            {localizedDiets.map((diet) => (
              <button
                key={diet.id}
                type="button"
                onClick={() => {
                  setDietFilter(diet.id);
                  setVisibleCount(RECIPE_PAGE_SIZE);
                }}
                aria-pressed={dietFilter === diet.id}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  dietFilter === diet.id
                    ? 'bg-[#222B24] dark:bg-[#639470] text-[#FDFCFA] dark:text-white'
                    : 'border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
                )}
              >
                {diet.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setSortByPantry((prev) => !prev);
              setVisibleCount(RECIPE_PAGE_SIZE);
            }}
            className="text-xs font-semibold text-[#568362] dark:text-[#82B38E] hover:text-[#487253] dark:hover:text-[#9AC9A6] cursor-pointer"
          >
            {sortByPantry
              ? t(
                  'Сортування: за вашими продуктами вдома',
                  'Sorted by: your home pantry'
                )
              : t('Сортування: за часом приготування', 'Sorted by: cooking time')}
          </button>
        </div>
      </div>

      <p className="mt-4 text-sm text-[#5C695F] dark:text-[#A9B8AC]" role="status">
        {t(
          `Показано ${Math.min(visibleCount, filteredRecipes.length)} із ${filteredRecipes.length} рецептів`,
          `Showing ${Math.min(visibleCount, filteredRecipes.length)} of ${filteredRecipes.length} recipes`
        )}
      </p>
      {filteredRecipes.length > 0 && (
        <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
          {t(
            `Відсоток показує, яку частку потрібних кількостей покривають ваші запаси. Оцінка докупки за цінами «${priceStoreName}».`,
            `The percentage shows how much of the required quantities your pantry covers. Grocery estimates use ${priceStoreName} prices.`,
          )}
        </p>
      )}

      {filteredRecipes.length > 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
          {filteredRecipes.slice(0, visibleCount).map((match) => {
            const { recipe } = match;
            const localized = localizeRecipe(recipe, language);
            return (
              <RecipeCard
                key={recipe.id}
                className="group flex flex-col justify-between rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-4 transition-colors hover:border-[#7DA988] dark:hover:border-[#639470]"
              >
                <button
                  type="button"
                  onClick={() => setActiveRecipe(recipe)}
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

                    <h2 className="mt-1.5 font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1] transition-colors group-hover:text-[#568362] dark:group-hover:text-[#82B38E]">
                      {localized.title}
                    </h2>

                    <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                      {localized.shortDescription}
                    </p>
                    {recipe.methodLabel && (
                      <p className="mt-2 text-xs font-medium text-[#568362] dark:text-[#82B38E]">{recipe.methodLabel[language]}</p>
                    )}
                    <RecipeShoppingEstimate match={match} />

                    <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-3 text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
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
                        <span>{formatServings(recipe.baseServings, language)}</span>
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

                    <div className="mt-2.5 flex items-center justify-between text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      <span>
                        {language === 'uk'
                          ? `Б ${localized.nutrition.proteinG} г · Ж ${localized.nutrition.fatG} г · В ${localized.nutrition.carbsG} г`
                          : `P ${localized.nutrition.proteinG} g · F ${localized.nutrition.fatG} g · C ${localized.nutrition.carbsG} g`}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#EDF4EE] dark:bg-[#202A22] px-2.5 py-1 font-semibold text-[#568362] dark:text-[#82B38E] transition-all duration-200 group-hover:bg-[#568362] dark:group-hover:bg-[#639470] group-hover:text-white">
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('Рецепт', 'Recipe')}</span>
                      </span>
                    </div>
                  </div>
                </button>
              </RecipeCard>
            );
          })}
        </div>
      ) : (
        <div className="mt-10 rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/45 dark:bg-[#202A22]/60 p-10 text-center">
          <p className="font-serif text-xl font-medium text-[#222B24] dark:text-[#F1F5F1]">
            {blockedByPreferences
              ? t('Жоден рецепт не відповідає вашим налаштуванням', 'No recipes match your settings')
              : t('Рецептів за цим запитом не знайдено', 'No recipes found')}
          </p>
          <p className="mt-1.5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {blockedByPreferences
              ? t(
                  'Серед результатів немає страв, які одночасно відповідають вибраному харчуванню, обмеженням щодо продуктів і наявній техніці.',
                  'None of these dishes satisfy the selected diets, ingredient restrictions, and available appliances together.',
                )
              : t(
                  'Змініть пошуковий запит, категорію або фільтр за типом харчування.',
                  'Adjust the search, meal category, or diet filter.',
                )}
          </p>
          {blockedByPreferences && (
            <Button type="button" variant="secondary" className="mt-4" onClick={() => {
              setActiveStep('kitchen');
              onNavigate('/cook');
            }}>
              {t('Переглянути налаштування', 'Review settings')}
            </Button>
          )}
        </div>
      )}

      {visibleCount < filteredRecipes.length && (
        <div className="mt-8 flex justify-center">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setVisibleCount((count) => count + RECIPE_PAGE_SIZE)}
          >
            {t('Показати більше рецептів', 'Show more recipes')}
          </Button>
        </div>
      )}

      <RecipeStepsDialog
        recipe={activeRecipe}
        open={activeRecipe !== null}
        onOpenChange={(open) => {
          if (!open) setActiveRecipe(null);
        }}
      />
    </section>
  );
}
