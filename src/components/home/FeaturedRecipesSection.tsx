import { ArrowRight, BookOpen, Clock, Flame, Users } from 'lucide-react';
import { DEMO_RECIPES } from '@/src/data/home';
import { localizeRecipe } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import { usePlanner } from '@/src/context/PlannerContext';
import type { AppRoute, RecipeSummary } from '@/src/types/navigation';
import { FoodImage } from '@/src/components/common/FoodImage';
import { RecipeCard } from '@/src/components/recipes/RecipeCard';
import { formatServings } from '@/src/lib/recipePortions';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';

interface FeaturedRecipesSectionProps {
  onNavigate: (route: AppRoute) => void;
  onSelectRecipe: (recipe: RecipeSummary) => void;
}

export function FeaturedRecipesSection({
  onNavigate,
  onSelectRecipe,
}: FeaturedRecipesSectionProps) {
  const { language, t } = useSettings();
  const { recipeSubstitutions, recipeRestrictions } = usePlanner();

  return (
    <section
      id="inspiration"
      aria-labelledby="inspiration-heading"
      className="border-t border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#111612] transition-colors duration-200"
    >
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 sm:py-22 lg:px-8 lg:py-24">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2
              id="inspiration-heading"
              className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] dark:text-[#F1F5F1] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              {t('Натхнення на сьогодні', 'Today’s inspiration')}
            </h2>
            <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[#5C695F] dark:text-[#A9B8AC] sm:text-base">
              {t(
                'Оберіть страву, щоб відкрити покроковий рецепт, орієнтовне КБЖУ та перелік інгредієнтів.',
                'Pick a dish to open step-by-step instructions, detailed macros, and its ingredient list.'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/recipes')}
            className="group inline-flex items-center gap-1.5 self-start whitespace-nowrap shrink-0 text-[15px] font-semibold text-[#568362] dark:text-[#82B38E] transition-colors hover:text-[#487253] dark:hover:text-[#9AC9A6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-sm py-1 sm:self-auto cursor-pointer"
          >
            <span>{t('Усі рецепти', 'All recipes')}</span>
            <ArrowRight
              className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {DEMO_RECIPES.map((recipe) => {
            const localized = localizeRecipe(applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], recipeRestrictions), language);
            return (
              <RecipeCard key={recipe.id} favorite={{ recipeId: recipe.id, title: localized.title }} className="group flex min-w-0 flex-col">
                <button
                  type="button"
                  onClick={() => onSelectRecipe(recipe)}
                  aria-label={`${t(
                    'Відкрити покроковий рецепт:',
                    'Open step-by-step recipe:'
                  )} ${localized.title}`}
                  className="flex w-full flex-1 flex-col rounded-2xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                >
                  <FoodImage
                    src={localized.imageSrc}
                    alt={localized.imageAlt}
                    className="shrink-0"
                  />

                  <div className="flex w-full flex-1 flex-col pt-5">
                    <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
                      {localized.category}
                    </div>

                    <h3 className="mt-2 font-serif text-2xl font-semibold leading-snug text-[#222B24] dark:text-[#F1F5F1] transition-colors duration-200 group-hover:text-[#568362] dark:group-hover:text-[#82B38E]">
                      {localized.title}
                    </h3>

                    <p className="mt-2 pb-4 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                      {localized.shortDescription}
                    </p>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-3.5 text-[13px] font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1">
                          <Clock
                            className="size-4 shrink-0 text-[#568362] dark:text-[#82B38E]"
                            aria-hidden="true"
                          />
                          <span>
                            {localized.cookingTimeMinutes} {t('хв', 'min')}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[#C2D1C5] dark:text-[#3A4B3E]"
                        >
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users
                            className="size-4 shrink-0 text-[#568362] dark:text-[#82B38E]"
                            aria-hidden="true"
                          />
                          <span>{formatServings(recipe.baseServings, language)}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[#C2D1C5] dark:text-[#3A4B3E]"
                        >
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Flame
                            className="size-4 shrink-0 text-[#568362] dark:text-[#82B38E]"
                            aria-hidden="true"
                          />
                          <span>
                            {localized.nutrition ? `${localized.nutrition.kcal.toLocaleString(language, { maximumFractionDigits: 1 })} ${t('ккал', 'kcal')}` : '—'}
                          </span>
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EDF4EE] dark:bg-[#202A22] px-2.5 py-1 font-semibold text-[#568362] dark:text-[#82B38E] transition-all duration-200 group-hover:bg-[#568362] dark:group-hover:bg-[#639470] group-hover:text-white">
                        <BookOpen className="size-4 shrink-0" aria-hidden="true" />
                        <span>{t('Рецепт', 'Recipe')}</span>
                      </span>
                    </div>
                  </div>
                </button>
              </RecipeCard>
            );
          })}
        </div>
      </div>
    </section>
  );
}
