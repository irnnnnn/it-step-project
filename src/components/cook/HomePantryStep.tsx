import { useState } from 'react';
import {
  Apple,
  ArrowLeft,
  ArrowRight,
  Beef,
  Carrot,
  Check,
  Croissant,
  Milk,
  Search,
  Soup,
  Wheat,
} from 'lucide-react';
import { HOME_PANTRY_CATEGORIES, HOME_PANTRY_ITEMS } from '@/src/data/planner';
import {
  localizePantryCategory,
  localizePantryItem,
} from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { HomePantryCategoryId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { ScrollReveal } from '@/src/components/common/ScrollReveal';
import { cn } from '@/src/lib/utils';

function CategoryIcon({ id }: { id: HomePantryCategoryId }) {
  switch (id) {
    case 'meat':
      return <Beef className="h-5 w-5" aria-hidden="true" />;
    case 'vegetables':
      return <Carrot className="h-5 w-5" aria-hidden="true" />;
    case 'fruits':
      return <Apple className="h-5 w-5" aria-hidden="true" />;
    case 'bread':
      return <Croissant className="h-5 w-5" aria-hidden="true" />;
    case 'dairy':
      return <Milk className="h-5 w-5" aria-hidden="true" />;
    case 'pantry':
      return <Wheat className="h-5 w-5" aria-hidden="true" />;
    case 'seasonings':
      return <Soup className="h-5 w-5" aria-hidden="true" />;
  }
}

interface HomePantryStepProps {
  selectedPantryIds: string[];
  onTogglePantryItem: (id: string) => void;
  onClearPantry: () => void;
  onEditPantry: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function HomePantryStep({
  selectedPantryIds,
  onTogglePantryItem,
  onClearPantry,
  onEditPantry,
  onBack,
  onNext,
}: HomePantryStepProps) {
  const { language, t } = useSettings();
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const matchingItems = HOME_PANTRY_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(normalizedQuery) ||
    localizePantryItem(item, 'en').label.toLowerCase().includes(normalizedQuery)
  );

  return (
    <div className="mt-10 space-y-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
            {t(
              'Що вже є вдома в холодильнику чи на кухні?',
              'What’s already in your fridge or pantry?'
            )}
          </h2>
          <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Для розрахунку покупок використовуються виміряні запаси з розділу «Мої продукти».',
              'Shopping quantities use measured stock from My Pantry.'
            )}
          </p>
          <button
            type="button"
            onClick={onEditPantry}
            className="mt-2 cursor-pointer text-sm font-semibold text-[#568362] underline underline-offset-2 dark:text-[#82B38E]"
          >
            {t('Уточнити кількість запасів', 'Update pantry quantities')}
          </button>
        </div>

        <button
          type="button"
          onClick={onClearPantry}
          className="text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC] hover:text-[#222B24] dark:hover:text-[#F1F5F1] self-start sm:self-auto cursor-pointer"
        >
          {t('Очистити все', 'Clear all')}
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#5C695F] dark:text-[#A9B8AC]" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t('Пошук продуктів у планувальнику', 'Search pantry items in the planner')}
          placeholder={t('Знайти продукт...', 'Search ingredient...')}
          className="h-11 w-full rounded-xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] pl-10 pr-4 text-sm text-[#222B24] dark:text-[#F1F5F1] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
        />
      </div>

      {matchingItems.length === 0 && (
        <p className="text-sm text-[#5C695F] dark:text-[#A9B8AC]" role="status">
          {t('Продуктів за цим запитом не знайдено.', 'No ingredients match this search.')}
        </p>
      )}

      <div className="space-y-8">
        {HOME_PANTRY_CATEGORIES.map((rawCategory) => {
          const category = localizePantryCategory(rawCategory, language);
          const items = matchingItems.filter(
            (item) => item.category === category.id
          ).map((item) => localizePantryItem(item, language));

          if (items.length === 0) return null;

          return (
            <ScrollReveal
              key={category.id}
              delay={0.04}
              yOffset={20}
              amount="some"
              className="border-t border-[#E3EAE4] dark:border-[#2A372D] pt-6 first:border-t-0 first:pt-0"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]">
                  <CategoryIcon id={category.id} />
                </span>
                <h3 className="font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                  {category.label}
                </h3>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {items.map((item) => {
                  const isSelected = selectedPantryIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onTogglePantryItem(item.id)}
                      aria-pressed={isSelected}
                      className={cn(
                        'flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition-all duration-200 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                        isSelected
                          ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1]'
                          : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1] hover:border-[#7DA988] dark:hover:border-[#639470]'
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[#568362] dark:text-[#82B38E] shrink-0">
                          <CategoryIcon id={category.id} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {isSelected && (
                        <Check
                          className="step-check-pop h-4 w-4 shrink-0 text-[#568362] dark:text-[#82B38E]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </ScrollReveal>
          );
        })}
      </div>

      <ScrollReveal yOffset={18} amount="some">
        <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
            {t('Позначено продуктів удома:', 'Checked items at home:')}{' '}
            <strong>{selectedPantryIds.length}</strong>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              className="bg-[#FDFCFA] dark:bg-[#181F1A] hover:bg-[#FDFCFA]/80 dark:hover:bg-[#181F1A]/80"
              onClick={onBack}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('Назад', 'Back')}</span>
            </Button>
            <Button type="button" size="lg" onClick={onNext}>
              <span>{t('Далі: Бюджет на тиждень', 'Next: Weekly budget')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </ScrollReveal>
    </div>
  );
}
