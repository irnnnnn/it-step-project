import { Plus, Utensils } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { preparedStatus, remainingServings, type PreparedDish, type PreparedUse } from '@/src/lib/preparedDishes';

/** Prepared dishes kept for later, with their actions. Dishes with nothing left are hidden. */
export function PreparedDishesSection({ dishes, uses, today, dishTitle, onAdd, onEdit, onUse }: {
  dishes: readonly PreparedDish[];
  uses: readonly PreparedUse[];
  today: string;
  dishTitle: (dish: PreparedDish) => string;
  onAdd: (trigger: HTMLButtonElement) => void;
  onEdit: (dish: PreparedDish, trigger: HTMLButtonElement) => void;
  onUse: (dish: PreparedDish, trigger: HTMLButtonElement) => void;
}) {
  const { t } = useSettings();
  const rows = dishes.map((dish) => ({ dish, left: remainingServings(dish, uses) })).filter(({ left }) => left > 0);

  return <section aria-labelledby="prepared-dishes-title" className="mt-5 rounded-2xl border border-border">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary px-4 py-2">
      <h2 id="prepared-dishes-title" className="flex items-center gap-2 text-sm font-semibold">
        <Utensils className="size-4" aria-hidden="true" />{t('Готові страви', 'Prepared dishes')}
      </h2>
      <Button type="button" variant="ghost" size="sm" aria-haspopup="dialog" onClick={(event) => onAdd(event.currentTarget)}>
        <Plus className="size-4" aria-hidden="true" />{t('Додати готову страву', 'Add a prepared dish')}
      </Button>
    </div>
    {rows.length ? <ul className="divide-y divide-border">
      {rows.map(({ dish, left }) => {
        const title = dishTitle(dish);
        const expired = preparedStatus(dish, today) === 'expired';
        return <li key={dish.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <div className="min-w-0 flex-1 text-sm">
            <p className="break-words font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">
              {t(`Порцій: ${left}`, `Servings: ${left}`)} · {dish.storage === 'fridge' ? t('холодильник', 'fridge') : t('морозильник', 'freezer')}
              {' · '}{t(`приготовано ${dish.cookedOn}`, `cooked ${dish.cookedOn}`)}
              {dish.expiresOn && <> · <span className={expired ? 'font-semibold text-[#8E4234] dark:text-[#F0A698]' : ''}>
                {expired ? t(`минуло ${dish.expiresOn}`, `passed ${dish.expiresOn}`) : t(`до ${dish.expiresOn}`, `use by ${dish.expiresOn}`)}
              </span></>}
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" aria-haspopup="dialog" aria-label={t(`Редагувати · ${title}`, `Edit · ${title}`)}
            onClick={(event) => onEdit(dish, event.currentTarget)}>{t('Редагувати', 'Edit')}</Button>
          <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" aria-label={expired ? t(`Списати · ${title}`, `Write off · ${title}`) : t(`Використати · ${title}`, `Use · ${title}`)}
            onClick={(event) => onUse(dish, event.currentTarget)}>{expired ? t('Списати', 'Write off') : t('Використати', 'Use')}</Button>
        </li>;
      })}
    </ul> : <p className="px-4 py-3 text-sm text-muted-foreground">
      {t('Тут зʼявляться залишки, які ви збережете після приготування, або страви, додані вручну.',
        'Leftovers you keep after cooking, or dishes you add by hand, will appear here.')}
    </p>}
  </section>;
}
