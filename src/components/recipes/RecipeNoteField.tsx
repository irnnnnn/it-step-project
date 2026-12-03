import { useCookbook } from '@/src/context/CookbookContext';
import { useSettings } from '@/src/context/SettingsContext';

export function RecipeNoteField({ recipeId }: { recipeId: string }) {
  const { cookbook, editCookbook } = useCookbook();
  const { t } = useSettings();
  return (
    <label className="block text-sm font-semibold">
      {t('Особиста нотатка', 'Personal note')}
      <textarea rows={4} value={cookbook.notes[recipeId] ?? ''}
        onChange={(event) => editCookbook({ type: 'note', recipeId, text: event.target.value })}
        placeholder={t('Запишіть свої зміни до рецепта або поради', 'Write down your recipe changes or tips')}
        className="mt-2 block w-full resize-y rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 py-2.5 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#181F1A]" />
    </label>
  );
}
