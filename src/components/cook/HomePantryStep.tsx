import {
  Apple,
  ArrowLeft,
  ArrowRight,
  Beef,
  Carrot,
  Check,
  Croissant,
  Milk,
  Wheat,
} from 'lucide-react';
import { HOME_PANTRY_CATEGORIES, HOME_PANTRY_ITEMS } from '@/src/data/planner';
import type { HomePantryCategoryId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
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
  }
}

interface HomePantryStepProps {
  selectedPantryIds: string[];
  onTogglePantryItem: (id: string) => void;
  onClearPantry: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function HomePantryStep({
  selectedPantryIds,
  onTogglePantryItem,
  onClearPantry,
  onBack,
  onNext,
}: HomePantryStepProps) {
  return (
    <div className="mt-10 space-y-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
            Що вже є вдома в холодильнику чи на кухні?
          </h2>
          <p className="mt-2 text-[15px] text-[#5C695F]">
            Позначте наявні продукти — ми врахуємо їх у рецептах і не будемо додавати зайві витрати до кошика.
          </p>
        </div>

        <button
          type="button"
          onClick={onClearPantry}
          className="text-sm font-medium text-[#5C695F] hover:text-[#222B24] self-start sm:self-auto cursor-pointer"
        >
          Очистити все
        </button>
      </div>

      <div className="space-y-8">
        {HOME_PANTRY_CATEGORIES.map((category) => {
          const items = HOME_PANTRY_ITEMS.filter(
            (item) => item.category === category.id
          );
          return (
            <div
              key={category.id}
              className="border-t border-[#E3EAE4] pt-6 first:border-t-0 first:pt-0"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#EDF4EE] text-[#568362]">
                  <CategoryIcon id={category.id} />
                </span>
                <h3 className="font-serif text-xl font-semibold text-[#222B24]">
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
                        'flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                        isSelected
                          ? 'border-[#568362] bg-[#EDF4EE] text-[#222B24]'
                          : 'border-[#E3EAE4] bg-[#FDFCFA] text-[#222B24] hover:border-[#7DA988]'
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[#568362] shrink-0">
                          <CategoryIcon id={category.id} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-[#568362]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24] tabular-nums">
          Позначено продуктів удома: <strong>{selectedPantryIds.length}</strong>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            className="bg-[#FDFCFA] hover:bg-[#FDFCFA]/80"
            onClick={onBack}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Назад</span>
          </Button>
          <Button type="button" size="lg" onClick={onNext}>
            <span>Далі: Бюджет на тиждень</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
