import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Bean,
  Check,
  Droplets,
  Egg,
  Fish,
  Flame,
  Flower2,
  Leaf,
  Milk,
  Nut,
  Shell,
  Sprout,
  Wheat,
} from 'lucide-react';
import { COMMON_DISLIKES, MAJOR_ALLERGENS } from '@/src/data/planner';
import type { AllergenId, DislikedFoodId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

function AllergenIcon({ id }: { id: AllergenId }) {
  switch (id) {
    case 'gluten':
      return <Wheat className="h-5 w-5" aria-hidden="true" />;
    case 'dairy':
      return <Milk className="h-5 w-5" aria-hidden="true" />;
    case 'eggs':
      return <Egg className="h-5 w-5" aria-hidden="true" />;
    case 'fish':
      return <Fish className="h-5 w-5" aria-hidden="true" />;
    case 'shellfish':
      return <Shell className="h-5 w-5" aria-hidden="true" />;
    case 'peanuts':
    case 'tree_nuts':
      return <Nut className="h-5 w-5" aria-hidden="true" />;
    case 'soy':
      return <Bean className="h-5 w-5" aria-hidden="true" />;
    case 'sesame':
    case 'celery':
      return <Sprout className="h-5 w-5" aria-hidden="true" />;
    case 'mustard':
      return <Flame className="h-5 w-5" aria-hidden="true" />;
    case 'honey':
      return <Droplets className="h-5 w-5" aria-hidden="true" />;
  }
}

interface AllergiesStepProps {
  selectedAllergens: AllergenId[];
  onToggleAllergen: (id: AllergenId) => void;
  onClearAllergens: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function AllergiesStep({
  selectedAllergens,
  onToggleAllergen,
  onClearAllergens,
  onBack,
  onNext,
}: AllergiesStepProps) {
  return (
    <div className="mt-10 space-y-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
            Чи є харчові алергії?
          </h2>
          <p className="mt-2 text-[15px] text-[#5C695F]">
            Позначте головні алергени, які потрібно повністю виключити з рецептів і списку продуктів.
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAllergens}
          className="text-sm font-medium text-[#568362] hover:text-[#487253] self-start sm:self-auto cursor-pointer"
        >
          Алергій немає (скинути)
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
        {MAJOR_ALLERGENS.map((allergen) => {
          const isSelected = selectedAllergens.includes(allergen.id);
          return (
            <button
              key={allergen.id}
              type="button"
              onClick={() => onToggleAllergen(allergen.id)}
              aria-pressed={isSelected}
              className={cn(
                'relative flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                isSelected
                  ? 'border-[#568362] bg-[#EDF4EE]'
                  : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988] hover:bg-[#EDF4EE]/40'
              )}
            >
              <span
                className={cn(
                  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors',
                  isSelected
                    ? 'bg-[#568362] text-white'
                    : 'bg-[#EDF4EE] text-[#568362]'
                )}
              >
                <AllergenIcon id={allergen.id} />
              </span>

              <div className="min-w-0 flex-1">
                <div className="font-medium text-[#222B24] leading-snug">
                  {allergen.label}
                </div>
                <div className="mt-0.5 text-xs text-[#5C695F]">
                  {allergen.hint}
                </div>
              </div>

              {isSelected && (
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#568362] text-white">
                  <Ban className="h-3 w-3" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24] tabular-nums">
          {selectedAllergens.length === 0
            ? 'Алергенів не обрано — усі інгредієнти доступні.'
            : `Виключено алергенів: ${selectedAllergens.length}`}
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
            <span>Далі: Що не подобається</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

interface DislikesStepProps {
  selectedDislikes: DislikedFoodId[];
  onToggleDislike: (id: DislikedFoodId) => void;
  onClearDislikes: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function DislikesStep({
  selectedDislikes,
  onToggleDislike,
  onClearDislikes,
  onBack,
  onNext,
}: DislikesStepProps) {
  return (
    <div className="mt-10 space-y-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
            Продукти, які не подобаються
          </h2>
          <p className="mt-2 text-[15px] text-[#5C695F]">
            Оберіть найпоширеніші продукти, які ви не любите або не хочете бачити у своїх стравах.
          </p>
        </div>

        <button
          type="button"
          onClick={onClearDislikes}
          className="text-sm font-medium text-[#568362] hover:text-[#487253] self-start sm:self-auto cursor-pointer"
        >
          Їм усе (очистити)
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {COMMON_DISLIKES.map((item) => {
          const isSelected = selectedDislikes.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggleDislike(item.id)}
              aria-pressed={isSelected}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                isSelected
                  ? 'border-[#568362] bg-[#EDF4EE] text-[#222B24]'
                  : 'border-[#E3EAE4] bg-[#FDFCFA] text-[#222B24] hover:border-[#7DA988]'
              )}
            >
              <span className="inline-flex items-center gap-2.5 text-sm font-medium">
                {item.id === 'cilantro' || item.id === 'broccoli' ? (
                  <Leaf className="h-4 w-4 text-[#568362] shrink-0" aria-hidden="true" />
                ) : (
                  <Flower2 className="h-4 w-4 text-[#7DA988] shrink-0" aria-hidden="true" />
                )}
                <span>{item.label}</span>
              </span>
              {isSelected && (
                <Check className="h-4 w-4 shrink-0 text-[#568362]" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24] tabular-nums">
          {selectedDislikes.length === 0
            ? 'Обмежень за смаком не обрано.'
            : `Виключено продуктів: ${selectedDislikes.length}`}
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
            <span>Далі: Що вже є вдома</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
