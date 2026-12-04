import { CopyPlus, Pencil, Trash2 } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { FoodImage } from '@/src/components/common/FoodImage';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { MenuEntry } from '@/src/lib/mealPlan';
import { formatServings } from '@/src/lib/recipePortions';

const actionClass = 'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#4A584D] hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#C5D1C7] dark:hover:bg-[#29362C]';

interface MenuDishCardProps {
  entry: MenuEntry;
  recipe: PlannerRecipe | undefined;
  title: string;
  conflict?: 'missing' | 'restrictions' | null;
  calories: number;
  price?: string;
  onOpen: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

export function MenuDishCard({
  entry, recipe, title, conflict, calories, price, onOpen, onEdit, onDuplicate, onRemove,
}: MenuDishCardProps) {
  const { language, t } = useSettings();
  const editLabel = t('Змінити або перенести', 'Edit or move');
  const duplicateLabel = t('Запланувати ще раз', 'Schedule again');
  const removeLabel = t('Видалити страву', 'Remove dish');

  return (
    <article className="relative min-w-0 overflow-hidden rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#3A4B3E] dark:bg-[#181F1A]">
      {recipe && <FavoriteRecipeButton recipeId={recipe.id} title={title} className="absolute right-3 top-3 z-10 size-8" />}
      {recipe ? (
        <button type="button" onClick={onOpen} className="group block w-full cursor-pointer px-2.5 pt-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#568362]">
          <FoodImage src={recipe.imageSrc} alt="" aspectClassName="aspect-[16/9]" className="rounded-lg" />
          <span className="mt-2 block break-words font-serif text-base font-semibold leading-snug text-[#222B24] group-hover:text-[#568362] dark:text-[#F1F5F1] dark:group-hover:text-[#82B38E]">{title}</span>
        </button>
      ) : (
        <h5 className="break-words px-2.5 pt-2.5 font-serif text-base font-semibold leading-snug">{title}</h5>
      )}
      <div className="space-y-1 px-2.5 py-2 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
        <p>{formatServings(entry.servings, language)}{recipe && ` · ${calories.toLocaleString(language, { maximumFractionDigits: 1 })} ${t('ккал', 'kcal')}`}</p>
        {recipe ? <p className="font-semibold text-[#487253] dark:text-[#9AC9A6]">{price}</p> : (
          <p className="font-medium text-[#8E4234] dark:text-[#F0A698]">
            {conflict === 'missing' ? t('Рецепт відсутній у каталозі. Замініть або видаліть страву.', 'The recipe is missing from the catalog. Replace or remove this dish.')
              : t('Потребує заміни за поточними налаштуваннями', 'Needs a replacement under your current settings')}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-[#E3EAE4] px-1.5 py-1 dark:border-[#2A372D]">
        <button type="button" onClick={onEdit} className={actionClass} aria-label={`${editLabel} · ${title}`} title={editLabel}>
          <Pencil className="size-4" aria-hidden="true" />
        </button>
        {recipe && (
          <button type="button" onClick={onDuplicate} className={actionClass} aria-label={`${duplicateLabel} · ${title}`} title={duplicateLabel}>
            <CopyPlus className="size-4" aria-hidden="true" />
          </button>
        )}
        <button type="button" onClick={onRemove} className={`${actionClass} ml-auto hover:text-[#9E4535] dark:hover:text-[#F0A698]`} aria-label={`${removeLabel} · ${title}`} title={removeLabel}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
