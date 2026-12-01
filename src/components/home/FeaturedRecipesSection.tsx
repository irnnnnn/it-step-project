import { ArrowRight, BookOpen, Clock, Flame, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { DEMO_RECIPES } from '@/src/data/home';
import { localizeRecipe } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute, DemoRecipe } from '@/src/types/navigation';
import { FoodImage } from '@/src/components/common/FoodImage';
import { cn } from '@/src/lib/utils';

interface FeaturedRecipesSectionProps {
  onNavigate: (route: AppRoute) => void;
  onSelectRecipe: (recipe: DemoRecipe) => void;
}

export function FeaturedRecipesSection({
  onNavigate,
  onSelectRecipe,
}: FeaturedRecipesSectionProps) {
  const { language, t } = useSettings();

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
                'Оберіть страву, щоб відкрити покроковий рецепт, точне КБЖУ та перелік інгредієнтів.',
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

        <div className="mt-12 grid grid-cols-1 items-start gap-10 md:grid-cols-2 lg:grid-cols-12 lg:gap-8">
          {DEMO_RECIPES.map((recipe) => {
            const localized = localizeRecipe(recipe, language, true);
            return (
              <motion.article
                key={recipe.id}
                whileHover={{ y: -4 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className={cn('group flex flex-col', recipe.columnClassName)}
              >
                <button
                  type="button"
                  onClick={() => onSelectRecipe(recipe)}
                  aria-label={`${t(
                    'Відкрити покроковий рецепт:',
                    'Open step-by-step recipe:'
                  )} ${localized.title}`}
                  className="block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                >
                  <FoodImage
                    src={localized.imageSrc}
                    alt={localized.imageAlt}
                    aspectClassName={localized.aspectClassName}
                  />

                  <div className="pt-5">
                    <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
                      {localized.category}
                    </div>

                    <h3 className="mt-2 font-serif text-2xl font-semibold leading-snug text-[#222B24] dark:text-[#F1F5F1] transition-colors duration-200 group-hover:text-[#568362] dark:group-hover:text-[#82B38E]">
                      {localized.title}
                    </h3>

                    <p className="mt-2 text-sm leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                      {localized.shortDescription}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E3EAE4] dark:border-[#2A372D] pt-3.5 text-[13px] font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1">
                          <Clock
                            className="h-4 w-4 text-[#568362] dark:text-[#82B38E]"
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
                            className="h-4 w-4 text-[#568362] dark:text-[#82B38E]"
                            aria-hidden="true"
                          />
                          <span>{localized.servingsLabel}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[#C2D1C5] dark:text-[#3A4B3E]"
                        >
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Flame
                            className="h-4 w-4 text-[#568362] dark:text-[#82B38E]"
                            aria-hidden="true"
                          />
                          <span>
                            {localized.nutrition.kcal} {t('ккал', 'kcal')}
                          </span>
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EDF4EE] dark:bg-[#202A22] px-2.5 py-1 font-semibold text-[#568362] dark:text-[#82B38E] transition-all duration-200 group-hover:bg-[#568362] dark:group-hover:bg-[#639470] group-hover:text-white">
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('Рецепт', 'Recipe')}</span>
                      </span>
                    </div>
                  </div>
                </button>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
