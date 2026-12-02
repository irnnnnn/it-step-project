import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Pencil,
  Plus,
  Refrigerator,
  Search,
} from 'lucide-react';
import { HOME_PANTRY_CATEGORIES, HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { formatPantryQuantity, PANTRY_UNITS, UNKNOWN_PANTRY_STOCK } from '@/src/data/pantryStock';
import {
  localizePantryCategory,
  localizePantryItem,
} from '@/src/data/translations';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import type { HomePantryCategoryId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { ScrollReveal } from '@/src/components/common/ScrollReveal';
import { PantryStockDialog } from '@/src/components/pantry/PantryStockDialog';
import { cn } from '@/src/lib/utils';
import { getCompatibleRecipe, getRecipeMatch } from '@/src/lib/recipeMatching';

interface PantryPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function PantryPage({ onNavigate }: PantryPageProps) {
  const { language, t } = useSettings();
  const { pantryIds, pantryStock, setPantryStock, setPantryIds } = useCart();
  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances } = usePlanner();
  const [activeCategory, setActiveCategory] = useState<
    HomePantryCategoryId | 'all'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stocksOnly, setStocksOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const stockFilter = useRef<HTMLButtonElement>(null);
  const editingItem = HOME_PANTRY_ITEMS.find(({ id }) => id === editingId);

  const localizedCategories = HOME_PANTRY_CATEGORIES.map((c) =>
    localizePantryCategory(c, language)
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HOME_PANTRY_ITEMS.filter((item) => {
      const matchesCat =
        activeCategory === 'all' || item.category === activeCategory;
      if (!matchesCat || (stocksOnly && !Object.hasOwn(pantryStock, item.id))) return false;

      const enItem = localizePantryItem(item, 'en');
      return (
        item.label.toLowerCase().includes(q) ||
        enItem.label.toLowerCase().includes(q)
      );
    }).map((item) => localizePantryItem(item, language));
  }, [activeCategory, searchQuery, stocksOnly, pantryStock, language]);

  const matchingRecipesCount = useMemo(() => {
    if (pantryIds.length === 0) return 0;
    const restrictions = {
      selectedAllergens,
      selectedDislikes,
      selectedDiet,
      selectedAppliances: hasSelectedAppliances ? selectedAppliances : undefined,
    };
    return PLANNER_RECIPES.filter((recipe) =>
      getCompatibleRecipe(recipe, restrictions) && getRecipeMatch(recipe, recipe.baseServings, pantryStock, null).coverage > 0
    ).length;
  }, [pantryIds.length, pantryStock, selectedAllergens, selectedDislikes,
    selectedDiet, hasSelectedAppliances, selectedAppliances]);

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
            {t('Мої продукти вдома', 'My Home Pantry')}
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Додавайте продукти, які вже є вдома, і вказуйте їхню кількість. Натисніть на продукт, щоб оновити запас.',
              'Add ingredients you already have and enter their quantities. Select an item to update its stock.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => onNavigate('/recipes')}
          >
            <span>
              {t('Рецепти', 'Recipes')} ({matchingRecipesCount})
            </span>
          </Button>
          <Button
            type="button"
            className="cta-header-btn"
            onClick={() => onNavigate('/cook')}
          >
            <span>{t('Що приготувати?', 'What to cook?')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <ScrollReveal yOffset={16} amount="some">
        <div className="mt-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={stockFilter}
            type="button"
            size="sm"
            variant={stocksOnly ? 'default' : 'outline'}
            aria-pressed={stocksOnly}
            onClick={() => setStocksOnly((value) => !value)}
          >
            <Refrigerator className="h-4 w-4" aria-hidden="true" />
            {t('Мої запаси', 'My stock')}
          </Button>
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            aria-pressed={activeCategory === 'all'}
            className={cn(
              'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
              activeCategory === 'all'
                ? 'bg-[#568362] dark:bg-[#639470] text-white'
                : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
            )}
          >
            {t('Усі категорії', 'All categories')}
          </button>

          {localizedCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setActiveCategory(category.id)}
              aria-pressed={activeCategory === category.id}
              className={cn(
                'whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                activeCategory === category.id
                  ? 'bg-[#568362] dark:bg-[#639470] text-white'
                  : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#E0ECE2] dark:hover:bg-[#29362C]'
              )}
            >
              {category.label}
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
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('Знайти продукт...', 'Search ingredient...')}
            aria-label={t(
              'Пошук продукту в моїх запасах',
              'Search pantry items'
            )}
            className="h-11 w-full rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] pl-10 pr-4 text-sm text-[#222B24] dark:text-[#F1F5F1] placeholder:text-[#768479] dark:placeholder:text-[#839387] focus:border-[#568362] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
          />
        </div>
      </div>
      </ScrollReveal>

      <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {filteredItems.map((item, index) => {
          const stock = pantryStock[item.id];
          const stockDescriptionId = `pantry-stock-${item.id}`;
          return (
            <ScrollReveal
              key={item.id}
              delay={Math.min((index % 5) * 0.035, 0.14)}
              yOffset={16}
            >
              <button
                type="button"
                onClick={(event) => {
                  editTrigger.current = event.currentTarget;
                  if (!stock) setPantryStock(item.id, UNKNOWN_PANTRY_STOCK);
                  setEditingId(item.id);
                }}
                aria-label={item.label}
                aria-haspopup="dialog"
                aria-describedby={stock ? stockDescriptionId : undefined}
                className={cn(
                  'flex h-full w-full items-center justify-between gap-2.5 rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                  stock
                    ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1]'
                    : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] text-[#5C695F] dark:text-[#A9B8AC] hover:border-[#7DA988] dark:hover:border-[#639470] hover:text-[#222B24] dark:hover:text-[#F1F5F1]'
                )}
              >
                <span className="min-w-0 break-words">
                  <span className="block text-sm font-medium leading-snug">{item.label}</span>
                  {stock && (
                    <span id={stockDescriptionId} className="mt-1 block text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                      {stock.quantity === null
                        ? t('Кількість не вказано', 'Quantity not specified')
                        : `${formatPantryQuantity(stock.quantity, language)} ${PANTRY_UNITS[stock.unit][language]}`}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors',
                    stock
                      ? 'bg-[#568362] dark:bg-[#639470] text-white'
                      : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]'
                  )}
                >
                  {stock ? (
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
              </button>
            </ScrollReveal>
          );
        })}
      </div>

      {filteredItems.length === 0 && (
        <p role="status" className="rounded-2xl bg-[#EDF4EE] dark:bg-[#202A22] p-5 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
          {stocksOnly && pantryIds.length === 0
            ? t('Запасів поки немає. Вимкніть фільтр, щоб додати продукти.', 'Your pantry is empty. Turn off the filter to add items.')
            : t('За цими фільтрами продуктів не знайдено.', 'No ingredients match these filters.')}
        </p>
      )}

      <ScrollReveal yOffset={20} amount="some">
        <div className="mt-10 flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="flex items-center gap-3 text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
            <Refrigerator
              className="h-5 w-5 text-[#568362] dark:text-[#82B38E]"
              aria-hidden="true"
            />
            <span>
              {language === 'uk' ? (
                <>
                  У запасах <strong>{pantryIds.length}</strong> продуктів ·
                  Підходить рецептів: <strong>{matchingRecipesCount}</strong>
                </>
              ) : (
                <>
                  Pantry items: <strong>{pantryIds.length}</strong> · Matching
                  recipes: <strong>{matchingRecipesCount}</strong>
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {pantryIds.length > 0 && (
              <button
                type="button"
                onClick={() => setPantryIds([])}
                className="text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1] cursor-pointer"
              >
                {t('Очистити все', 'Clear all')}
              </button>
            )}
            <Button type="button" onClick={() => onNavigate('/recipes')}>
              <span>{t('Переглянути рецепти', 'Browse recipes')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </ScrollReveal>

      {editingItem && (
        <PantryStockDialog
          key={editingItem.id}
          label={localizePantryItem(editingItem, language).label}
          stock={pantryStock[editingItem.id] ?? UNKNOWN_PANTRY_STOCK}
          onChange={(stock) => setPantryStock(editingItem.id, stock)}
          onRemove={() => {
            setPantryStock(editingItem.id, null);
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
          restoreFocus={() => {
            const target = editTrigger.current?.isConnected ? editTrigger.current : stockFilter.current;
            target?.focus();
          }}
        />
      )}
    </section>
  );
}
