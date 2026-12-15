import { Ban, CircleCheck, CopyPlus, Minus, Pencil, Pin, Plus, RefreshCw, Trash2, Utensils } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { FoodImage } from '@/src/components/common/FoodImage';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { MenuEntry } from '@/src/lib/mealPlan';
import { formatServings } from '@/src/lib/recipePortions';
import { cn } from '@/src/lib/utils';

const actionClass = 'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#4A584D] hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#C5D1C7] dark:hover:bg-[#29362C]';

interface MenuDishCardProps {
  entry: MenuEntry;
  recipe: PlannerRecipe | undefined;
  title: string;
  conflict?: 'missing' | 'restrictions' | 'leftover' | null;
  batchServings: number;
  cookedServings?: number;
  readyLeftover?: boolean;
  /** Ready food from the fridge: nothing is bought or cooked for it. */
  fromFridge?: boolean;
  eaten?: boolean;
  onMarkEaten?: () => void;
  variant: 'week' | 'day' | 'list';
  calories?: number;
  price?: string;
  onOpen: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onRemove: () => void;
  onTogglePin: () => void;
  onExclude?: () => void;
  onReuse?: () => void;
  onMarkCooked?: () => void;
  onServingsStep?: (delta: 1 | -1) => void;
  onReplace?: () => void;
}

export function MenuDishCard({
  entry, recipe, title, conflict, batchServings, cookedServings, readyLeftover, fromFridge, eaten, onMarkEaten, variant,
  calories, price, onOpen, onEdit, onDuplicate, onRemove, onTogglePin, onExclude, onReuse, onMarkCooked, onServingsStep, onReplace,
}: MenuDishCardProps) {
  const { language, t } = useSettings();
  const editLabel = t('Змінити або перенести', 'Edit or move');
  const duplicateLabel = t('Копіювати на інший день', 'Copy to another day');
  const replaceLabel = t('Замінити страву', 'Replace dish');
  const fewerLabel = t('Менше порцій', 'Fewer servings');
  const moreLabel = t('Більше порцій', 'More servings');
  const removeLabel = t('Видалити страву', 'Remove dish');
  const pinLabel = t('Зафіксувати страву', 'Pin dish');
  const excludeLabel = t('Виключити з поточного меню', 'Exclude from this menu');
  const reuseLabel = t('Запланувати готові порції', 'Schedule cooked servings');
  const cookedLabel = t('Позначити приготованим', 'Mark as cooked');
  const eatenLabel = t('Позначити зʼїденим', 'Mark as eaten');
  const cardTitle = <span className={cn('block break-words font-serif font-semibold leading-snug', variant === 'week' ? 'text-sm' : 'text-base')}>{title}</span>;
  const bodyClass = cn('flex min-w-0 gap-2 px-2.5 pt-2.5', variant === 'list' && 'items-center', variant === 'day' && 'items-start');

  return (
    <article className="relative min-w-0 overflow-hidden rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#3A4B3E] dark:bg-[#181F1A]">
      {recipe && !entry.leftoverOf ? (
        <div className={bodyClass}>
          <button type="button" onClick={onOpen} className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
            {variant !== 'week' && <FoodImage src={recipe.imageSrc} alt="" aspectClassName="aspect-square"
              className={cn('shrink-0 rounded-lg', variant === 'day' ? 'w-16 sm:w-20' : 'w-11')} />}
            {cardTitle}
          </button>
          <FavoriteRecipeButton recipeId={recipe.id} title={title} className="size-8 shrink-0" />
        </div>
      ) : (
        <h5 className="px-2.5 pt-2.5">{cardTitle}</h5>
      )}
      <div className="space-y-1 px-2.5 py-2 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
        <div className="flex flex-wrap items-center gap-1">
          {onServingsStep && <button type="button" onClick={() => onServingsStep(-1)} disabled={entry.servings <= 1}
            className={cn(actionClass, 'size-7 disabled:cursor-not-allowed disabled:opacity-40')} aria-label={`${fewerLabel} · ${title}`} title={fewerLabel}>
            <Minus className="size-3.5" aria-hidden="true" />
          </button>}
          <p>{formatServings(entry.servings, language)}{calories !== undefined && ` · ${calories.toLocaleString(language, { maximumFractionDigits: 1 })} ${t('ккал', 'kcal')}`}</p>
          {onServingsStep && <button type="button" onClick={() => onServingsStep(1)}
            className={cn(actionClass, 'size-7')} aria-label={`${moreLabel} · ${title}`} title={moreLabel}>
            <Plus className="size-3.5" aria-hidden="true" />
          </button>}
        </div>
        {recipe ? <p className="font-semibold text-[#487253] dark:text-[#9AC9A6]">
          {fromFridge ? (eaten ? t('Зʼїдено · з холодильника', 'Eaten · from the fridge') : t('З холодильника · без покупок', 'From the fridge · nothing to buy'))
            : entry.leftoverOf ? (readyLeftover ? t('Готові порції', 'Cooked servings ready') : t('З готової партії', 'From a cooked batch')) : price}
        </p> : (
          <p className="font-medium text-[#8E4234] dark:text-[#F0A698]">
            {conflict === 'missing' ? t('Рецепт відсутній у каталозі. Замініть або видаліть страву.', 'The recipe is missing from the catalog. Replace or remove this dish.')
              : conflict === 'leftover' ? t('Перевірте партію та кількість готових порцій.', 'Check the linked batch and available cooked servings.')
              : t('Конфлікт із харчовими обмеженнями або доступною технікою.', 'Conflicts with dietary restrictions or available appliances.')}
          </p>
        )}
        {cookedServings !== undefined
          ? <p className="font-semibold text-[#487253] dark:text-[#9AC9A6]">{t('Приготовано', 'Cooked')} · {formatServings(cookedServings, language)}</p>
          : batchServings > entry.servings && <p>{t('Приготувати', 'Cook')} · {formatServings(batchServings, language)}</p>}
        {entry.pinned && <p className="font-medium">{t('Зафіксовано', 'Pinned')}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-[#E3EAE4] px-1.5 py-1 dark:border-[#2A372D]">
        {onEdit && <button type="button" onClick={onEdit} className={actionClass} aria-label={`${editLabel} · ${title}`} title={editLabel}>
          <Pencil className="size-4" aria-hidden="true" />
        </button>}
        {recipe && onDuplicate && (
          <button type="button" onClick={onDuplicate} className={actionClass} aria-label={`${duplicateLabel} · ${title}`} title={duplicateLabel}>
            <CopyPlus className="size-4" aria-hidden="true" />
          </button>
        )}
        {onReplace && <button type="button" onClick={onReplace} className={actionClass} aria-label={`${replaceLabel} · ${title}`} title={replaceLabel}>
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>}
        <button type="button" onClick={onTogglePin} className={actionClass} aria-pressed={Boolean(entry.pinned)}
          aria-label={`${pinLabel} · ${title}`} title={pinLabel}>
          <Pin className={entry.pinned ? 'size-4 fill-current' : 'size-4'} aria-hidden="true" />
        </button>
        {onReuse && <button type="button" onClick={onReuse} className={actionClass} aria-label={`${reuseLabel} · ${title}`} title={reuseLabel}>
          <Utensils className="size-4" aria-hidden="true" />
        </button>}
        {onMarkCooked && <button type="button" onClick={onMarkCooked} className={actionClass} aria-label={`${cookedLabel} · ${title}`} title={cookedLabel}>
          <CircleCheck className="size-4" aria-hidden="true" />
        </button>}
        {onMarkEaten && <button type="button" onClick={onMarkEaten} className={actionClass} aria-label={`${eatenLabel} · ${title}`} title={eatenLabel}>
          <CircleCheck className="size-4" aria-hidden="true" />
        </button>}
        {onExclude && <button type="button" onClick={onExclude} className={actionClass} aria-label={`${excludeLabel} · ${title}`} title={excludeLabel}>
          <Ban className="size-4" aria-hidden="true" />
        </button>}
        <button type="button" onClick={onRemove} className={`${actionClass} ml-auto hover:text-[#9E4535] dark:hover:text-[#F0A698]`} aria-label={`${removeLabel} · ${title}`} title={removeLabel}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
