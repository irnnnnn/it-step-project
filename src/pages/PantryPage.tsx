import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Refrigerator,
  Search,
} from 'lucide-react';
import { HOME_PANTRY_CATEGORIES, HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { useCart } from '@/src/context/CartContext';
import type { AppRoute } from '@/src/types/navigation';
import type { HomePantryCategoryId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

interface PantryPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function PantryPage({ onNavigate }: PantryPageProps) {
  const { pantryIds, togglePantryId, setPantryIds } = useCart();
  const [activeCategory, setActiveCategory] = useState<
    HomePantryCategoryId | 'all'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HOME_PANTRY_ITEMS.filter((item) => {
      const matchesCat =
        activeCategory === 'all' || item.category === activeCategory;
      const matchesSearch = item.label.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [activeCategory, searchQuery]);

  const matchingRecipesCount = useMemo(() => {
    if (pantryIds.length === 0) return 0;
    return PLANNER_RECIPES.filter((recipe) =>
      recipe.pantryIds.some((id) => pantryIds.includes(id))
    ).length;
  }, [pantryIds]);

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
            Мої продукти вдома
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-[#5C695F]">
            Відмічайте продукти, що вже є у вашому холодильнику та на поличках — ми одразу врахуємо їх у каталозі рецептів і під час розрахунку бюджету.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => onNavigate('/recipes')}
          >
            <span>Рецепти ({matchingRecipesCount})</span>
          </Button>
          <Button type="button" onClick={() => onNavigate('/cook')}>
            <span>Що приготувати?</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="mt-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={cn(
              'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
              activeCategory === 'all'
                ? 'bg-[#568362] text-white'
                : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
            )}
          >
            Усі категорії
          </button>

          {HOME_PANTRY_CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setActiveCategory(category.id)}
              className={cn(
                'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                activeCategory === category.id
                  ? 'bg-[#568362] text-white'
                  : 'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2]'
              )}
            >
              {category.label}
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
            placeholder="Знайти продукт..."
            aria-label="Пошук продукту в моїх запасах"
            className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] pl-10 pr-4 text-sm text-[#222B24] placeholder:text-[#768479] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
          />
        </div>
      </div>

      <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {filteredItems.map((item) => {
          const isSelected = pantryIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => togglePantryId(item.id)}
              aria-pressed={isSelected}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                isSelected
                  ? 'border-[#568362] bg-[#EDF4EE] text-[#222B24]'
                  : 'border-[#E3EAE4] bg-[#FDFCFA] text-[#5C695F] hover:border-[#7DA988] hover:text-[#222B24]'
              )}
            >
              <span className="text-sm font-medium leading-snug">
                {item.label}
              </span>
              <span
                className={cn(
                  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors',
                  isSelected
                    ? 'bg-[#568362] text-white'
                    : 'bg-[#EDF4EE] text-[#568362]'
                )}
              >
                {isSelected ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-10 flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="flex items-center gap-3 text-sm text-[#222B24] tabular-nums">
          <Refrigerator className="h-5 w-5 text-[#568362]" aria-hidden="true" />
          <span>
            У вас вдома відмічено <strong>{pantryIds.length}</strong> продуктів · Підходить рецептів:{' '}
            <strong>{matchingRecipesCount}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {pantryIds.length > 0 && (
            <button
              type="button"
              onClick={() => setPantryIds([])}
              className="text-sm font-medium text-[#5C695F] hover:text-[#222B24] cursor-pointer"
            >
              Очистити все
            </button>
          )}
          <Button type="button" onClick={() => onNavigate('/recipes')}>
            <span>Переглянути рецепти</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  );
}
