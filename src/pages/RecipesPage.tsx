import { useDeferredValue, useMemo, useState } from 'react';
import { ArrowLeft, Search, Sparkles } from 'lucide-react';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { SUPERMARKET_META_EN } from '@/src/data/translations';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { accountRecipeRestrictions } from '@/src/lib/accountPlanning';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useRecommendations } from '@/src/context/useRecommendations';
import type { AppRoute, RecipeSummary } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { RecipeCatalogFilterPanel, RecipeSortSelect, RecipeThemeList } from '@/src/components/recipes/RecipeCatalogFilters';
import { RecipeCatalogGrid } from '@/src/components/recipes/RecipeCatalogGrid';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import {
  buildRecipeCatalog,
  DEFAULT_RECIPE_FILTERS,
  filterRecipeCatalog,
  getCatalogRestrictions,
  hasMeasuredPantryMatches,
  isPersonalRecipeSort,
  type RecipeCatalogFilters,
  type RecipeCatalogSort,
} from '@/src/lib/recipeCatalog';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';

const RECIPE_PAGE_SIZE = 24;
const RECIPE_ORIGINS = [...new Set(PLANNER_RECIPES.map(({ origin }) => origin))];

interface RecipesPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function RecipesPage({ onNavigate }: RecipesPageProps) {
  const { language, t } = useSettings();
  const { enabled, food } = usePersonalization();
  const { selectedStore } = useCart();
  const { recipeRestrictions, recipeSubstitutions, setActiveStep } = usePlanner();
  const priceStore = selectedStore ?? SUPERMARKETS[0];
  const priceStoreName = language === 'uk' ? priceStore.name : SUPERMARKET_META_EN[priceStore.id].name;
  const [filters, setFilters] = useState(DEFAULT_RECIPE_FILTERS);
  const [sort, setSort] = useState<RecipeCatalogSort>(() =>
    new URLSearchParams(window.location.search).get('sort') === 'nutrition' ? 'nutrition' : 'pantry');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [usePlannerSettings, setUsePlannerSettings] = useState(false);
  const [visibleCount, setVisibleCount] = useState(RECIPE_PAGE_SIZE);
  const [activeRecipe, setActiveRecipe] = useState<RecipeSummary | null>(null);
  const [initialServings, setInitialServings] = useState<number>();

  const updateFilter = <Key extends keyof RecipeCatalogFilters>(key: Key, value: RecipeCatalogFilters[Key]) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setVisibleCount(RECIPE_PAGE_SIZE);
  };

  const resetFilters = () => {
    setFilters(DEFAULT_RECIPE_FILTERS);
    setSearchQuery('');
    setUsePlannerSettings(false);
    setSort('pantry');
    setVisibleCount(RECIPE_PAGE_SIZE);
  };

  const advancedFilterCount = (Object.keys(filters) as (keyof RecipeCatalogFilters)[])
    .filter((key) => key !== 'theme' && filters[key] !== DEFAULT_RECIPE_FILTERS[key]).length + Number(usePlannerSettings);
  const hasAllergens = recipeRestrictions.selectedAllergens.length > 0;
  const hasPlannerRestrictions = recipeRestrictions.selectedDislikes.length > 0 ||
    recipeRestrictions.selectedDiet !== 'no_limits' || recipeRestrictions.selectedAppliances !== undefined;
  const canReset = advancedFilterCount > 0 || filters.theme !== 'any' ||
    searchQuery !== '' || sort !== 'pantry';

  const catalogRestrictions = useMemo(() => {
    const base = getCatalogRestrictions(recipeRestrictions, usePlannerSettings);
    return enabled ? accountRecipeRestrictions(base, food, true) : base;
  }, [recipeRestrictions, usePlannerSettings, enabled, food]);
  const recommendations = useRecommendations(catalogRestrictions);
  const emptyPantry = Object.keys(recommendations.pantry).length === 0;

  const recipeVariants = useMemo(() => PLANNER_RECIPES.map((recipe) =>
    applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], catalogRestrictions)),
  [catalogRestrictions, recipeSubstitutions]);
  const catalog = useMemo(() => buildRecipeCatalog(recipeVariants, recommendations.pantry, priceStore, recommendations.dated),
    [recipeVariants, recommendations.pantry, priceStore, recommendations.dated]);
  const { entries: filteredRecipes, blockedByPreferences } = useMemo(() =>
    filterRecipeCatalog(catalog, filters, deferredSearch, sort, catalogRestrictions, undefined, undefined,
      isPersonalRecipeSort(sort) ? recommendations.evaluate : undefined),
  [catalog, filters, deferredSearch, sort, catalogRestrictions, recommendations]);
  const pantryFallback = filters.theme === 'pantry' && !hasMeasuredPantryMatches(catalog);

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-5 sm:px-6 sm:py-10 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <button type="button" onClick={() => onNavigate('/')}
            className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-[#5C695F] hover:text-[#568362] dark:text-[#A9B8AC] dark:hover:text-[#82B38E]">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t('На головну', 'Back to Home')}
          </button>
          <h1 className="mt-1.5 font-serif text-[1.7rem] font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl">
            {t('База рецептів', 'Recipe Catalog')}
          </h1>
        </div>
        <Button type="button" variant="outline" size="sm" className="min-h-10 shrink-0"
          onClick={() => onNavigate('/cook')}>
          <Sparkles className="size-4" aria-hidden="true" />
          <span className="sm:hidden">{t('План меню', 'Meal plan')}</span>
          <span className="hidden sm:inline">{t('Підібрати під бюджет', 'Plan with budget')}</span>
        </Button>
      </div>

      <div className="mt-4 space-y-2.5 sm:mt-5">
        <div className="relative w-full sm:max-w-xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5C695F] dark:text-[#A9B8AC]" aria-hidden="true" />
          <input type="search" value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setVisibleCount(RECIPE_PAGE_SIZE);
            }}
            placeholder={t('Знайти страву чи інгредієнт', 'Find a dish or ingredient')}
            aria-label={t('Пошук рецептів', 'Search recipes')}
            className="h-11 w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] pl-10 pr-4 text-base text-[#222B24] placeholder:text-[#627167] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#181F1A] dark:text-[#F1F5F1] dark:placeholder:text-[#A9B8AC]"
          />
        </div>

        <RecipeThemeList value={filters.theme} onChange={(value) => updateFilter('theme', value)} />
        <RecipeCatalogFilterPanel filters={filters} origins={RECIPE_ORIGINS} active={advancedFilterCount} onChange={updateFilter}>
          {hasPlannerRestrictions && (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-[#5C695F] min-[390px]:col-span-2 dark:text-[#A9B8AC]">
              <input type="checkbox" checked={usePlannerSettings} onChange={(event) => {
                setUsePlannerSettings(event.target.checked);
                setVisibleCount(RECIPE_PAGE_SIZE);
              }} className="mt-0.5 size-4 shrink-0 accent-[#568362]" />
              {t('Враховувати харчування, небажані продукти й техніку з планувальника',
                 'Apply planner diet, disliked foods and appliances')}
            </label>
          )}
        </RecipeCatalogFilterPanel>
        {hasAllergens && (
          <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Враховано збережені обмеження щодо алергенів.', 'Your saved allergen exclusions are active.')}{' '}
            <button type="button" className="min-h-8 cursor-pointer font-semibold text-[#487253] underline underline-offset-2 dark:text-[#9AC9A6]"
              onClick={() => { setActiveStep('allergies'); onNavigate('/cook'); }}>
              {t('Змінити алергени', 'Edit allergen exclusions')}
            </button>
          </p>
        )}
        {pantryFallback && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-[#EDF4EE] px-3 py-2 text-sm text-[#334A38] dark:bg-[#202A22] dark:text-[#C5D1C7]">
            <p>{emptyPantry
              ? t('Запаси порожні. Спочатку показуємо прості домашні страви.', 'Your pantry is empty. Simple home-cooked dishes come first.')
              : t('Додайте або уточніть кількість запасів для підбору.', 'Add or confirm pantry quantities for better matches.')}</p>
            <button type="button" onClick={() => onNavigate('/pantry')}
              className="min-h-8 cursor-pointer font-semibold underline underline-offset-2">
              {t('Мої продукти', 'My pantry')}
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-[#E3EAE4] pb-3 dark:border-[#2A372D]">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[#222B24] dark:text-[#F1F5F1]" role="status">
            {t(
              `Показано ${Math.min(visibleCount, filteredRecipes.length)} із ${filteredRecipes.length} рецептів`,
              `Showing ${Math.min(visibleCount, filteredRecipes.length)} of ${filteredRecipes.length} recipes`
            )}
          </p>
          {filteredRecipes.length > 0 && (
            <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t(`Оцінка цін · ${priceStoreName}`, `Price estimates · ${priceStoreName}`)}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <RecipeSortSelect value={sort} emptyPantry={emptyPantry} onChange={(value) => {
            setSort(value);
            setVisibleCount(RECIPE_PAGE_SIZE);
          }} />
          {canReset && filteredRecipes.length > 0 && <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={resetFilters}>
            {t('Скинути фільтри', 'Reset filters')}
          </Button>}
        </div>
      </div>

      {filteredRecipes.length > 0 ? (
        <RecipeCatalogGrid entries={filteredRecipes} visibleCount={visibleCount} onOpen={(recipe, servings) => {
          setActiveRecipe(recipe);
          setInitialServings(servings);
        }} />
      ) : (
        <div className="mt-4 rounded-3xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#EDF4EE]/45 dark:bg-[#202A22]/60 p-5 text-center sm:p-10">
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
              : emptyPantry && filters.pantryOnly
                ? t('У запасах порожньо. Вимкніть фільтр наявності, щоб побачити рецепти для покупок.',
                    'Your pantry is empty. Turn off the pantry-only filter to see recipes you can shop for.')
                : t('Змініть пошуковий запит або скиньте фільтри каталогу.',
                    'Adjust your search or reset the catalog filters.')}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {canReset && <Button type="button" variant="outline" onClick={resetFilters}>
              {t('Скинути фільтри', 'Reset filters')}
            </Button>}
            {blockedByPreferences && <Button type="button" variant="secondary" onClick={() => {
              setActiveStep(usePlannerSettings ? 'kitchen' : 'allergies');
              onNavigate('/cook');
            }}>
              {t('Переглянути налаштування', 'Review settings')}
            </Button>}
          </div>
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
        initialServings={initialServings}
        open={activeRecipe !== null}
        onOpenChange={(open) => {
          if (!open) setActiveRecipe(null);
        }}
      />
    </section>
  );
}
