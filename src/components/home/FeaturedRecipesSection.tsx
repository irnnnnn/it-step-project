import { ArrowRight, BookOpen, Clock, Flame, Users } from 'lucide-react';
import { DEMO_RECIPES } from '@/src/data/home';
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
  return (
    <section
      id="inspiration"
      aria-labelledby="inspiration-heading"
      className="border-t border-[#E3EAE4] bg-[#FDFCFA]"
    >
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 sm:py-22 lg:px-8 lg:py-24">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2
              id="inspiration-heading"
              className="font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Натхнення на сьогодні
            </h2>
            <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[#5C695F] sm:text-base">
              Оберіть страву, щоб відкрити покроковий рецепт, точне КБЖУ та перелік інгредієнтів.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/recipes')}
            className="group inline-flex items-center gap-1.5 self-start whitespace-nowrap shrink-0 text-[15px] font-semibold text-[#568362] transition-colors hover:text-[#487253] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] rounded-sm py-1 sm:self-auto cursor-pointer"
          >
            <span>Усі рецепти</span>
            <ArrowRight
              className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-12 grid grid-cols-1 items-start gap-10 md:grid-cols-2 lg:grid-cols-12 lg:gap-8">
          {DEMO_RECIPES.map((recipe) => (
            <article
              key={recipe.id}
              className={cn('group flex flex-col', recipe.columnClassName)}
            >
              <button
                type="button"
                onClick={() => onSelectRecipe(recipe)}
                aria-label={`Відкрити покроковий рецепт: ${recipe.title}`}
                className="block w-full rounded-2xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
              >
                <FoodImage
                  src={recipe.imageSrc}
                  alt={recipe.imageAlt}
                  aspectClassName={recipe.aspectClassName}
                />

                <div className="pt-5">
                  <div className="text-xs font-semibold tracking-wider text-[#568362] uppercase">
                    {recipe.category}
                  </div>

                  <h3 className="mt-2 font-serif text-2xl font-semibold leading-snug text-[#222B24] transition-colors duration-200 group-hover:text-[#568362]">
                    {recipe.title}
                  </h3>

                  <p className="mt-2 text-sm leading-relaxed text-[#5C695F]">
                    {recipe.shortDescription}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E3EAE4] pt-3.5 text-[13px] font-medium text-[#5C695F] tabular-nums">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-4 w-4 text-[#568362]" aria-hidden="true" />
                        <span>{recipe.cookingTimeMinutes} хв</span>
                      </span>
                      <span aria-hidden="true" className="text-[#C2D1C5]">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-4 w-4 text-[#568362]" aria-hidden="true" />
                        <span>{recipe.servingsLabel}</span>
                      </span>
                      <span aria-hidden="true" className="text-[#C2D1C5]">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-4 w-4 text-[#568362]" aria-hidden="true" />
                        <span>{recipe.nutrition.kcal} ккал</span>
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#568362] transition-colors group-hover:text-[#487253]">
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      <span>Рецепт</span>
                    </span>
                  </div>
                </div>
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
