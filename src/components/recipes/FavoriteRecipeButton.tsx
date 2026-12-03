import { Heart } from 'lucide-react';
import { useCookbook } from '@/src/context/CookbookContext';
import { useSettings } from '@/src/context/SettingsContext';
import { cn } from '@/src/lib/utils';

export function FavoriteRecipeButton({ recipeId, title, className }: { recipeId: string; title: string; className?: string }) {
  const { cookbook, editCookbook } = useCookbook();
  const { t } = useSettings();
  const saved = cookbook.favoriteIds.includes(recipeId);
  return (
    <button type="button"
      aria-label={`${t('Обране', 'Favorite')} · ${title}`}
      aria-pressed={saved}
      title={saved ? t('Прибрати з обраного', 'Remove from favorites') : t('Додати до обраного', 'Add to favorites')}
      onClick={() => editCookbook({ type: 'favorite', recipeId })}
      className={cn('inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]',
        saved ? 'border-[#ECD1CD] bg-[#FFF1EE] text-[#A83C43] hover:bg-[#F7DCD7] dark:border-[#68424A] dark:bg-[#432830] dark:text-[#FFA8B0]'
          : 'border-[#E3EAE4] bg-[#FDFCFA] text-[#487253] hover:bg-[#EDF4EE] dark:border-[#3A4B3E] dark:bg-[#202A22] dark:text-[#9AC9A6]',
        className)}>
      <Heart className={cn('size-5', saved && 'fill-current')} aria-hidden="true" />
    </button>
  );
}
