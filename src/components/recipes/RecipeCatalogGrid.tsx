import { memo } from 'react';
import { BookOpen, Clock, Flame, Users } from 'lucide-react';
import { FoodImage } from '@/src/components/common/FoodImage';
import { RecipeCard } from '@/src/components/recipes/RecipeCard';
import { PantryMatchBadge, RecipeShoppingEstimate } from '@/src/components/recipes/RecipeMatchDetails';
import { useSettings } from '@/src/context/SettingsContext';
import { getRecipeOriginLabel, RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '@/src/data/recipeCatalogLabels';
import recipePreviewIds from '@/src/data/recipePreviewIds.json';
import { localizeRecipe } from '@/src/data/translations';
import type { CatalogEntry } from '@/src/lib/recipeCatalog';
import { formatServings } from '@/src/lib/recipePortions';
import { RecipeGoalContribution } from '@/src/components/recipes/RecipeGoalContribution';
import type { RecipeSummary } from '@/src/types/navigation';

const previewIds = new Set(recipePreviewIds);

export const RecipeCatalogGrid = memo(function RecipeCatalogGrid({ entries, visibleCount, onOpen }: {
  entries: readonly CatalogEntry[];
  visibleCount: number;
  onOpen: (recipe: RecipeSummary, servings?: number) => void;
}) {
  const { language, t } = useSettings();
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-6 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
      {entries.slice(0, visibleCount).map((match, index) => {
        const { recipe, totalMinutes, missingIngredients, price } = match;
        const localized = localizeRecipe(recipe, language);
        const preview = previewIds.has(recipe.id) ? `/assets/recipes/previews/${recipe.id}` : null;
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
              onClick={() => onOpen(recipe, match.recommendation?.servings)}
              className="block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
            >
              <FoodImage
                src={preview ? `${preview}-384.webp` : localized.imageSrc}
                srcSet={preview ? `${preview}-384.webp 384w, ${preview}-768.webp 768w` : undefined}
                sizes={preview ? '(min-width: 1200px) 330px, (min-width: 1024px) 30vw, (min-width: 640px) 44vw, calc(100vw - 64px)' : undefined}
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : undefined}
                alt={localized.imageAlt}
                aspectClassName="aspect-[16/10] sm:aspect-[4/3]"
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
                    {price.amountUah > 0 && (price.usesReference ? t(' · Довідково', ' · Reference')
                      : !price.unpriced && t(' · За перевіреними цінами', ' · Based on checked prices'))}</span>
                  {missingIngredients > 0 && <span>{(match.unknownQuantities > 0
                    ? t(`Бракує або треба уточнити — ${missingIngredients}`, `Missing or unconfirmed — ${missingIngredients}`)
                    : t(`Бракує продуктів — ${missingIngredients}`, `Missing ingredients — ${missingIngredients}`))}</span>}
                </p>
                <RecipeShoppingEstimate match={match} />
                {match.recommendation && (
                  <div className="mt-2 text-xs text-muted-foreground">
                    {match.recommendation.leftover && <p>{t(`Уже приготовано: ${match.recommendation.leftover.servings} порц. у холодильнику.`,
                      `Already cooked: ${match.recommendation.leftover.servings} servings in the fridge.`)}</p>}
                    {match.recommendation.usesExpiring.length > 0 && <p>{t('Використає продукти, термін яких наближається.', 'Uses ingredients that expire soon.')}</p>}
                    {match.recommendation.similar && <p>{t('Спільні інгредієнти з обраними стравами.', 'Shares ingredients with saved dishes.')}</p>}
                    {match.recommendation.explicitPreference && <p>{t('Враховано твої харчові вподобання.', 'Matches your stated food preferences.')}</p>}
                    <RecipeGoalContribution nutrition={recipe.nutrition} targets={match.recommendation.nutrition.targets}
                      partial={recipe.ingredientVariant?.nutrition === 'partial'} showAmounts={false} />
                  </div>
                )}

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
                    <span>{formatServings(match.recommendation?.servings ?? recipe.baseServings, language)}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Flame
                      className="h-3.5 w-3.5 text-[#568362] dark:text-[#82B38E]"
                      aria-hidden="true"
                    />
                    <span>
                      {!localized.nutrition || localized.ingredientVariant?.nutrition === 'partial' ? t('КБЖУ потребує уточнення', 'Nutrition needs confirmation')
                        : `${nutritionAmount(localized.nutrition.kcal)} ${t('ккал/порц.', 'kcal/serving')}`}
                    </span>
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                  <span>
                    {localized.nutrition && (language === 'uk'
                      ? `Б ${nutritionAmount(localized.nutrition.proteinG)} г · Ж ${nutritionAmount(localized.nutrition.fatG)} г · В ${nutritionAmount(localized.nutrition.carbsG)} г`
                      : `P ${nutritionAmount(localized.nutrition.proteinG)} g · F ${nutritionAmount(localized.nutrition.fatG)} g · C ${nutritionAmount(localized.nutrition.carbsG)} g`)}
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
  );
});
