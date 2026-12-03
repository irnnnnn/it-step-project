import { Star } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';

export function CookingRating({ rating, onChange }: { rating: number | null; onChange: (rating: number | null) => void }) {
  const { t } = useSettings();
  return (
    <div role="group" aria-label={t('Оцінка рецепта', 'Recipe rating')} className="flex flex-wrap gap-1">
      {[1, 2, 3, 4, 5].map((value) => (
        <button key={value} type="button" aria-pressed={rating === value}
          aria-label={t(`Оцінити на ${value} із 5`, `Rate ${value} out of 5`)}
          onClick={() => onChange(rating === value ? null : value)}
          className="grid size-11 cursor-pointer place-items-center rounded-xl text-[#886321] hover:bg-[#F4EBD5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#E6C77B] dark:hover:bg-[#3D3321]">
          <Star aria-hidden="true" className={`size-6 ${value <= (rating ?? 0) ? 'fill-current' : ''}`} />
        </button>
      ))}
    </div>
  );
}
