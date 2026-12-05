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
import { getRecipeOriginLabel, RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '@/src/data/recipeCatalogLabels';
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
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { RecipeCard } from '@/src/components/recipes/RecipeCard';
import { RecipeCatalogFilterPanel, RecipeCollectionSelect, RecipeSortSelect } from '@/src/components/recipes/RecipeCatalogFilters';
import { PantryMatchBadge, RecipeShoppingEstimate } from '@/src/components/recipes/RecipeMatchDetails';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { formatServings } from '@/src/lib/recipePortions';
import {
  buildRecipeCatalog,
  DEFAULT_RECIPE_FILTERS,
  filterRecipeCatalog,
  getCatalogRestrictions,
  type RecipeCatalogFilters,
  type RecipeCatalogSort,
} from '@/src/lib/recipeCatalog';
import { cn } from '@/src/lib/utils';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';

const MEAL_FILTERS: RecipeCatalogFilters['meal'][] = [
  'any',
  'Сніданок',
  'Обід',
  'Вечеря',
  'Перекус',
];
const RECIPE_PAGE_SIZE = 24;
const RECIPE_ORIGINS = [...new Set(PLANNER_RECIPES.map(({ origin }) => origin))];

interface RecipesPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function RecipesPage({ onNavigate }: RecipesPageProps) {
  const { language, t } = useSettings();
  const { pantryStock, selectedStore } = useCart();
  const { recipeRestrictions, recipeSubstitutions, setActiveStep } = usePlanner();
  const priceStore = selectedStore ?? SUPERMARKETS[0];
  const priceStoreName = language === 'uk' ? priceStore.name : SUPERMARKET_META_EN[priceStore.id].name;
  const [filters, setFilters] = useState(DEFAULT_RECIPE_FILTERS);
  const [sort, setSort] = useState<RecipeCatalogSort>('pantry');
  const [searchQuery, setSearchQuery] = useState('');
  const [usePlannerSettings, setUsePlannerSettings] = useState(false);
  const [visibleCount, setVisibleCount] = useState(RECIPE_PAGE_SIZE);
  const [activeRecipe, setActiveRecipe] = useState<DemoRecipe | null>(null);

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

  const localizedDiets = DIET_STYLES.map((d) => localizeDiet(d, language));
  const advancedFilterCount = (Object.keys(filters) as (keyof RecipeCatalogFilters)[])
    .filter((key) => key !== 'meal' && key !== 'diet' && key !== 'collection' && filters[key] !== DEFAULT_RECIPE_FILTERS[key]).length;
  const hasAllergens = recipeRestrictions.selectedAllergens.length > 0;
  const emptyPantry = Object.keys(pantryStock).length === 0;
  const hasPlannerRestrictions = recipeRestrictions.selectedDislikes.length > 0 ||
    recipeRestrictions.selectedDiet !== 'no_limits' || recipeRestrictions.selectedAppliances !== undefined;
  const canReset = usePlannerSettings || advancedFilterCount > 0 || filters.meal !== 'any' || filters.diet !== 'no_limits' || filters.collection !== 'any' ||
    searchQuery !== '' || sort !== 'pantry';

  const catalogRestrictions = useMemo(() => getCatalogRestrictions(recipeRestrictions, usePlannerSettings),
    [recipeRestrictions, usePlannerSettings]);

  const recipeVariants = useMemo(() => PLANNER_RECIPES.map((recipe) =>
    applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], catalogRestrictions)),
  [catalogRestrictions, recipeSubstitutions]);
  const catalog = useMemo(() => buildRecipeCatalog(recipeVariants, pantryStock, priceStore),
    [recipeVariants, pantryStock, priceStore]);
  const { entries: filteredRecipes, blockedByPreferences } = useMemo(() =>
    filterRecipeCatalog(catalog, filters, searchQuery, sort, catalogRestrictions),
  [catalog, filters, searchQuery, sort, catalogRestrictions]);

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
              emptyPantry
                ? 'У запасах поки порожньо. У стандартному сортуванні спочатку показано прості домашні страви.'
                : 'Підбір враховує кількість продуктів у ваших запасах. Відкрийте рецепт, щоб переглянути КБЖУ та покрокові інструкції.',
              emptyPantry
                ? 'Your pantry is empty. The default order puts simple home-cooked dishes first.'
                : 'Matching uses your pantry quantities. Open a recipe for nutrition and step-by-step instructions.'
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
                onClick={() => updateFilter('meal', cat)}
                aria-pressed={filters.meal === cat}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                  filters.meal === cat
                    ? 'bg-[#568362] dark:bg-[#639470] text-white'
                    : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
                )}
              >
                {cat === 'any' ? t('Усі', 'All') : language === 'uk' ? cat : CATEGORY_EN[cat]}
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

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Харчування:', 'Diet:')}
          </span>
          {localizedDiets.map((diet) => (
            <button
              key={diet.id}
              type="button"
              onClick={() => updateFilter('diet', diet.id)}
              aria-pressed={filters.diet === diet.id}
              className={cn(
                'whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                filters.diet === diet.id
                  ? 'bg-[#222B24] dark:bg-[#639470] text-[#FDFCFA] dark:text-white'
                  : 'border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
              )}
            >
              {diet.label}
            </button>
          ))}
        </div>
        <RecipeCatalogFilterPanel filters={filters} origins={RECIPE_ORIGINS} active={advancedFilterCount} onChange={updateFilter} />
        {hasAllergens && (
          <p className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Враховано збережені обмеження щодо алергенів.', 'Your saved allergen exclusions are active.')}{' '}
            <button type="button" className="cursor-pointer font-semibold text-[#487253] underline underline-offset-2 dark:text-[#9AC9A6]"
              onClick={() => { setActiveStep('allergies'); onNavigate('/cook'); }}>
              {t('Змінити алергени', 'Edit allergen exclusions')}
            </button>
          </p>
        )}
        {hasPlannerRestrictions && (
          <label className="inline-flex cursor-pointer items-start gap-2 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            <input type="checkbox" checked={usePlannerSettings} onChange={(event) => {
              setUsePlannerSettings(event.target.checked);
              setVisibleCount(RECIPE_PAGE_SIZE);
            }} className="mt-0.5 size-4 shrink-0 accent-[#568362]" />
            {t('Враховувати харчування, небажані продукти й техніку з планувальника',
               'Apply planner diet, disliked foods and appliances')}
          </label>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 border-b border-[#E3EAE4] pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-[#2A372D]">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[#222B24] dark:text-[#F1F5F1]" role="status">
            {t(
              `Показано ${Math.min(visibleCount, filteredRecipes.length)} із ${filteredRecipes.length} рецептів`,
              `Showing ${Math.min(visibleCount, filteredRecipes.length)} of ${filteredRecipes.length} recipes`
            )}
          </p>
          {filteredRecipes.length > 0 && (
            <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t(`Вартість порції й докупки оцінено за цінами «${priceStoreName}».`,
                 `Serving and grocery costs use ${priceStoreName} price estimates.`)}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <RecipeCollectionSelect value={filters.collection} onChange={(value) => updateFilter('collection', value)} />
          <RecipeSortSelect value={sort} emptyPantry={emptyPantry} onChange={(value) => {
            setSort(value);
            setVisibleCount(RECIPE_PAGE_SIZE);
          }} />
          {filteredRecipes.length > 0 && <Button type="button" variant="outline" size="sm" disabled={!canReset} onClick={resetFilters}>
            {t('Скинути фільтри', 'Reset filters')}
          </Button>}
        </div>
      </div>

      {filteredRecipes.length > 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
          {filteredRecipes.slice(0, visibleCount).map((match) => {
            const { recipe, totalMinutes, missingIngredients, price } = match;
            const localized = localizeRecipe(recipe, language);
            const hours = Math.floor(totalMinutes / 60);
            const minutes = totalMinutes % 60;
            const duration = [hours ? `${hours} ${t('год', 'h')}` : '', minutes || !hours ? `${minutes} ${t('хв', 'min')}` : '']
              .filter(Boolean).join(' ');
            const nutritionAmount = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });
            const servingPrice = price.amountUah.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            return (
              <RecipeCard
                key={recipe.id}
                favorite={{ recipeId: recipe.id, title: localized.title, inset: true }}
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
                    <p className="mt-1 text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC]">
                      {RECIPE_DISH_TYPES[recipe.dishType][language]} · {getRecipeOriginLabel(recipe.origin, language)} · {RECIPE_DIFFICULTIES[recipe.difficulty][language]}
                    </p>

                    <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                      {localized.shortDescription}
                    </p>
                    {recipe.methodLabel && (
                      <p className="mt-2 text-xs font-medium text-[#568362] dark:text-[#82B38E]">{recipe.methodLabel[language]}</p>
                    )}
                    <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium tabular-nums text-[#222B24] dark:text-[#F1F5F1]">
                      <span>{price.unpriced === 0
                        ? t(`≈ ${servingPrice} ₴/порц.`, `≈ ${servingPrice} UAH/serving`)
                        : price.amountUah > 0
                          ? t(`Від ${servingPrice} ₴/порц. · Неповна оцінка`, `From ${servingPrice} UAH/serving · Partial estimate`)
                          : t('Вартість порції невідома', 'Serving cost unavailable')}
                        {price.usesReference && price.amountUah > 0 && t(' · Довідково', ' · Reference')}</span>
                      {missingIngredients > 0 && <span>{(match.unknownQuantities > 0
                        ? t(`Бракує або треба уточнити — ${missingIngredients}`, `Missing or unconfirmed — ${missingIngredients}`)
                        : t(`Бракує продуктів — ${missingIngredients}`, `Missing ingredients — ${missingIngredients}`))}</span>}
                    </p>
                    <RecipeShoppingEstimate match={match} />

                    <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-3 text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock
                          className="h-3.5 w-3.5 text-[#568362] dark:text-[#82B38E]"
                          aria-hidden="true"
                        />
                        <span>{duration}</span>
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
                          {localized.ingredientVariant?.nutrition === 'partial' ? t('КБЖУ потребує уточнення', 'Nutrition needs confirmation')
                            : `${nutritionAmount(localized.nutrition.kcal)} ${t('ккал/порц.', 'kcal/serving')}`}
                        </span>
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      <span>
                        {language === 'uk'
                          ? `Б ${nutritionAmount(localized.nutrition.proteinG)} г · Ж ${nutritionAmount(localized.nutrition.fatG)} г · В ${nutritionAmount(localized.nutrition.carbsG)} г`
                          : `P ${nutritionAmount(localized.nutrition.proteinG)} g · F ${nutritionAmount(localized.nutrition.fatG)} g · C ${nutritionAmount(localized.nutrition.carbsG)} g`}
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
        open={activeRecipe !== null}
        onOpenChange={(open) => {
          if (!open) setActiveRecipe(null);
        }}
      />
    </section>
  );
}
