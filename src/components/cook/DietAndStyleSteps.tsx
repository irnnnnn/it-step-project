import {
  ArrowLeft,
  ArrowRight,
  Check,
  CookingPot,
  Drumstick,
  Flame,
  Heart,
  Leaf,
  Salad,
  Sparkles,
  Sprout,
  Timer,
  UtensilsCrossed,
  WheatOff,
} from 'lucide-react';
import { DIET_STYLES, RECIPE_VIBES } from '@/src/data/planner';
import type { DietStyleId, RecipeVibeId } from '@/src/types/supermarket';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

function DietIcon({ id }: { id: DietStyleId }) {
  switch (id) {
    case 'no_limits':
      return <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />;
    case 'keto':
      return <Flame className="h-5 w-5" aria-hidden="true" />;
    case 'vegan':
      return <Sprout className="h-5 w-5" aria-hidden="true" />;
    case 'vegetarian':
      return <Leaf className="h-5 w-5" aria-hidden="true" />;
    case 'high_protein':
      return <Drumstick className="h-5 w-5" aria-hidden="true" />;
    case 'fasting':
      return <Sparkles className="h-5 w-5" aria-hidden="true" />;
    case 'gluten_free':
      return <WheatOff className="h-5 w-5" aria-hidden="true" />;
    case 'balanced':
      return <Heart className="h-5 w-5" aria-hidden="true" />;
  }
}

function VibeIcon({ id }: { id: RecipeVibeId }) {
  switch (id) {
    case 'quick_simple':
      return <Timer className="h-5 w-5" aria-hidden="true" />;
    case 'home_classic':
      return <Heart className="h-5 w-5" aria-hidden="true" />;
    case 'fresh_veggies':
      return <Salad className="h-5 w-5" aria-hidden="true" />;
    case 'one_pan':
      return <CookingPot className="h-5 w-5" aria-hidden="true" />;
  }
}

interface DietStepProps {
  selectedDiet: DietStyleId;
  onSelectDiet: (diet: DietStyleId) => void;
  onBack: () => void;
  onNext: () => void;
}

export function DietStep({
  selectedDiet,
  onSelectDiet,
  onBack,
  onNext,
}: DietStepProps) {
  return (
    <div className="mt-10 space-y-10">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
          Оберіть стиль харчування
        </h2>
        <p className="mt-2 text-[15px] text-[#5C695F]">
          Підкажіть, якого харчування ви дотримуєтесь, щоб ми залишили лише підходящі страви та продукти.
        </p>

        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DIET_STYLES.map((diet) => {
            const isSelected = selectedDiet === diet.id;
            return (
              <button
                key={diet.id}
                type="button"
                onClick={() => onSelectDiet(diet.id)}
                aria-pressed={isSelected}
                className={cn(
                  'relative flex flex-col items-start gap-3 rounded-2xl border p-5 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                  isSelected
                    ? 'border-[#568362] bg-[#EDF4EE] -translate-y-0.5'
                    : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988] hover:bg-[#EDF4EE]/40'
                )}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={cn(
                      'inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors',
                      isSelected
                        ? 'bg-[#568362] text-white'
                        : 'bg-[#EDF4EE] text-[#568362]'
                    )}
                  >
                    <DietIcon id={diet.id} />
                  </span>
                  {isSelected && (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#568362] text-white">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  )}
                </div>

                <div>
                  <div className="font-serif text-lg font-semibold text-[#222B24]">
                    {diet.label}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-[#5C695F]">
                    {diet.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24]">
          Обраний стиль:{' '}
          <strong>
            {DIET_STYLES.find((d) => d.id === selectedDiet)?.label}
          </strong>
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
            <span>Далі: Що тобі підходить?</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

interface RecipeVibeStepProps {
  selectedVibes: RecipeVibeId[];
  onToggleVibe: (vibe: RecipeVibeId) => void;
  onBack: () => void;
  onNext: () => void;
}

export function RecipeVibeStep({
  selectedVibes,
  onToggleVibe,
  onBack,
  onNext,
}: RecipeVibeStepProps) {
  return (
    <div className="mt-10 space-y-10">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#222B24] sm:text-3xl">
          Що тобі підходить?
        </h2>
        <p className="mt-2 text-[15px] text-[#5C695F]">
          Оберіть формат приготування рецептів, який найкраще пасує вашому ритму життя (можна кілька).
        </p>

        <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {RECIPE_VIBES.map((vibe) => {
            const isSelected = selectedVibes.includes(vibe.id);
            return (
              <button
                key={vibe.id}
                type="button"
                onClick={() => onToggleVibe(vibe.id)}
                aria-pressed={isSelected}
                className={cn(
                  'relative flex items-start gap-4 rounded-3xl border p-6 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                  isSelected
                    ? 'border-[#568362] bg-[#EDF4EE] -translate-y-0.5'
                    : 'border-[#E3EAE4] bg-[#FDFCFA] hover:border-[#7DA988] hover:bg-[#EDF4EE]/40'
                )}
              >
                <span
                  className={cn(
                    'inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors',
                    isSelected
                      ? 'bg-[#568362] text-white'
                      : 'bg-[#EDF4EE] text-[#568362]'
                  )}
                >
                  <VibeIcon id={vibe.id} />
                </span>

                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-xl font-semibold text-[#222B24]">
                      {vibe.label}
                    </h3>
                    {isSelected && (
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#568362] text-white">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#5C695F]">
                    {vibe.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24] tabular-nums">
          Обрано вподобань: <strong>{selectedVibes.length}</strong>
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
            <span>Далі: Алергії</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
