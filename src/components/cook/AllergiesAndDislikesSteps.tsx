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
import { localizeAllergen, localizeDislike } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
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
  const { language, t } = useSettings();
  const localizedAllergens = MAJOR_ALLERGENS.map((a) =>
    localizeAllergen(a, language)
  );

  return (
    <div className="mt-10 space-y-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
            {t('Чи є харчові алергії?', 'Any food allergies?')}
          </h2>
          <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Позначте головні алергени, які потрібно повністю виключити з рецептів і списку продуктів.',
              'Select major allergens to exclude completely from all recipes and shopping lists.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAllergens}
          className="text-sm font-medium text-[#568362] dark:text-[#82B38E] hover:text-[#487253] dark:hover:text-[#9AC9A6] self-start sm:self-auto cursor-pointer"
        >
          {t('Алергій немає (скинути)', 'No allergies (clear)')}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
        {localizedAllergens.map((allergen) => {
          const isSelected = selectedAllergens.includes(allergen.id);
          return (
            <button
              key={allergen.id}
              type="button"
              onClick={() => onToggleAllergen(allergen.id)}
              aria-pressed={isSelected}
              className={cn(
                'relative flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all duration-200 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                isSelected
                  ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22]'
                  : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] hover:border-[#7DA988] dark:hover:border-[#639470] hover:bg-[#EDF4EE]/40 dark:hover:bg-[#202A22]/60'
              )}
            >
              <span
                className={cn(
                  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors',
                  isSelected
                    ? 'bg-[#568362] dark:bg-[#639470] text-white'
                    : 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]'
                )}
              >
                <AllergenIcon id={allergen.id} />
              </span>

              <div className="min-w-0 flex-1">
                <div className="font-medium text-[#222B24] dark:text-[#F1F5F1] leading-snug">
                  {allergen.label}
                </div>
                <div className="mt-0.5 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                  {allergen.hint}
                </div>
              </div>

              {isSelected && (
                <span className="step-check-pop inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#568362] dark:bg-[#639470] text-white">
                  <Ban className="h-3 w-3" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
          {selectedAllergens.length === 0
            ? t(
                'Алергенів не обрано — усі інгредієнти доступні.',
                'No allergens selected — all ingredients are included.'
              )
            : `${t('Виключено алергенів:', 'Excluded allergens:')} ${
                selectedAllergens.length
              }`}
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
            <span>{t('Далі: Що не подобається', 'Next: Disliked foods')}</span>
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
  const { language, t } = useSettings();
  const localizedDislikes = COMMON_DISLIKES.map((d) =>
    localizeDislike(d, language)
  );

  return (
    <div className="mt-10 space-y-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#222B24] dark:text-[#F1F5F1] sm:text-3xl">
            {t('Продукти, які не подобаються', 'Ingredients you dislike')}
          </h2>
          <p className="mt-2 text-[15px] text-[#5C695F] dark:text-[#A9B8AC]">
            {t(
              'Оберіть найпоширеніші продукти, які ви не любите або не хочете бачити у своїх стравах.',
              'Pick common ingredients you’d rather keep off your plate.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onClearDislikes}
          className="text-sm font-medium text-[#568362] dark:text-[#82B38E] hover:text-[#487253] dark:hover:text-[#9AC9A6] self-start sm:self-auto cursor-pointer"
        >
          {t('Їм усе (очистити)', 'I eat everything (clear)')}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {localizedDislikes.map((item) => {
          const isSelected = selectedDislikes.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggleDislike(item.id)}
              aria-pressed={isSelected}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3.5 text-left transition-all duration-200 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
                isSelected
                  ? 'border-[#568362] dark:border-[#639470] bg-[#EDF4EE] dark:bg-[#202A22] text-[#222B24] dark:text-[#F1F5F1]'
                  : 'border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1] hover:border-[#7DA988] dark:hover:border-[#639470]'
              )}
            >
              <span className="inline-flex items-center gap-2.5 text-sm font-medium">
                {item.id === 'cilantro' || item.id === 'broccoli' ? (
                  <Leaf
                    className="h-4 w-4 text-[#568362] dark:text-[#82B38E] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Flower2
                    className="h-4 w-4 text-[#7DA988] dark:text-[#74A681] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>{item.label}</span>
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

      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="text-sm text-[#222B24] dark:text-[#F1F5F1] tabular-nums">
          {selectedDislikes.length === 0
            ? t(
                'Обмежень за смаком не обрано.',
                'No taste exclusions selected.'
              )
            : `${t('Виключено продуктів:', 'Excluded foods:')} ${
                selectedDislikes.length
              }`}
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
            <span>{t('Далі: Що вже є вдома', 'Next: Home pantry')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
