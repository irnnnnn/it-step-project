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
import { useCart } from '@/src/context/CartContext';
import type { AppRoute, DemoRecipe } from '@/src/types/navigation';
import type { DietStyleId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { cn } from '@/src/lib/utils';

type MealFilter = 'Усі' | 'Сніданок' | 'Обід' | 'Вечеря' | 'Перекус';

const MEAL_FILTERS: MealFilter[] = [
  'Усі',
  'Сніданок',
  'Обід',
  'Вечеря',
  'Перекус',
];

interface RecipesPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function RecipesPage({ onNavigate }: RecipesPageProps) {
  const { pantryIds } = useCart();
  const [mealFilter, setMealFilter] = useState<MealFilter>('Усі');
  const [dietFilter, setDietFilter] = useState<DietStyleId>('no_limits');
  const [sortByPantry, setSortByPantry] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRecipe, setActiveRecipe] = useState<DemoRecipe | null>(null);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = PLANNER_RECIPES.filter((recipe) => {
      if (mealFilter !== 'Усі' && recipe.category !== mealFilter) {
        return false;
      }
      if (dietFilter !== 'no_limits' && !recipe.diets.includes(dietFilter)) {
        return false;
      }
      if (!q) return true;
      const inTitle = recipe.title.toLowerCase().includes(q);
      const inDesc = recipe.shortDescription.toLowerCase().includes(q);
      const inIng = recipe.ingredients.some((i) =>
        i.name.toLowerCase().includes(q)
      );
      return inTitle || inDesc || inIng;
    }).map((recipe) => {
      const pantryHits = recipe.pantryIds.filter((id) =>
        pantryIds.includes(id)
      ).length;
      return { recipe, pantryHits };
    });

    if (sortByPantry) {
      list.sort((a, b) => {
        if (b.pantryHits !== a.pantryHits) {
          return b.pantryHits - a.pantryHits;
        }
        return a.recipe.cookingTimeMinutes - b.recipe.cookingTimeMinutes;
      });
    } else {
      list.sort(
        (a, b) => a.recipe.cookingTimeMinutes - b.recipe.cookingTimeMinutes
      );
    }

    return list;
  }, [mealFilter, dietFilter, sortByPantry, searchQuery, pantryIds]);

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E3EAE4] pb-7 sm:flex-row sm:items-end">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C695F] transition-colors hover:text-[#568362] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>На головну</span>
          </button>

          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-[#222B24] sm:text-4xl">
            База рецептів
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-[#5C695F]">
            Добірка домашніх та популярних страв із часом приготування, розрахунком КБЖУ й покроковими інструкціями — сортується за наявними продуктами у вас вдома ({pantryIds.length} шт.).
          </p>
        </div>

        <Button type="button" onClick={() => onNavigate('/cook')}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Підібрати під бюджет</span>
        </Button>
      </div>

      <div className="mt-8 space-y-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            {MEAL_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setMealFilter(cat)}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                  mealFilter === cat
                    ? 'bg-[#568362] text-white'
                    : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
                )}
              >
                {cat}
              </button>
            ))}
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
              placeholder="Пошук за стравою чи продуктом..."
              aria-label="Пошук рецептів"
              className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] pl-10 pr-4 text-sm text-[#222B24] placeholder:text-[#768479] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3EAE4] pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-[#5C695F]">
              Харчування:
            </span>
            {DIET_STYLES.map((diet) => (
              <button
                key={diet.id}
                type="button"
                onClick={() => setDietFilter(diet.id)}
                className={cn(
                  'whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  dietFilter === diet.id
                    ? 'bg-[#222B24] text-[#FDFCFA]'
                    : 'border border-[#E3EAE4] bg-[#FDFCFA] text-[#5C695F] hover:text-[#222B24]'
                )}
              >
                {diet.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortByPantry((prev) => !prev)}
            className="text-xs font-semibold text-[#568362] hover:text-[#487253] cursor-pointer"
          >
            {sortByPantry
              ? 'Сортування: за вашими продуктами вдома'
              : 'Сортування: за часом приготування'}
          </button>
        </div>
      </div>

      {filteredRecipes.length > 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
          {filteredRecipes.map(({ recipe, pantryHits }) => (
            <article
              key={recipe.id}
              className="group flex flex-col justify-between rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-4 transition-colors hover:border-[#7DA988]"
            >
              <button
                type="button"
                onClick={() => setActiveRecipe(recipe)}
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
                    {pantryHits > 0 && (
                      <span className="normal-case font-medium text-[#5C695F] tabular-nums">
                        Удома є {pantryHits} з {recipe.ingredients.length}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-1.5 font-serif text-xl font-semibold text-[#222B24] transition-colors group-hover:text-[#568362]">
                    {recipe.title}
                  </h2>

                  <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F]">
                    {recipe.shortDescription}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#E3EAE4] pt-3 text-xs font-medium text-[#5C695F] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                      <span>{recipe.cookingTimeMinutes} хв</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                      <span>{recipe.servingsLabel}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5 text-[#568362]" aria-hidden="true" />
                      <span>{recipe.nutrition.kcal} ккал</span>
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs text-[#5C695F] tabular-nums">
                    <span>
                      Б {recipe.nutrition.proteinG} г · Ж {recipe.nutrition.fatG} г · В {recipe.nutrition.carbsG} г
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#568362]">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Рецепт</span>
                    </span>
                  </div>
                </div>
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-3xl border border-[#E3EAE4] bg-[#EDF4EE]/45 p-10 text-center">
          <p className="font-serif text-xl font-medium text-[#222B24]">
            Рецептів за цим запитом не знайдено
          </p>
          <p className="mt-1.5 text-sm text-[#5C695F]">
            Спробуйте обрати категорію «Усі» або змінити пошуковий запит.
          </p>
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
