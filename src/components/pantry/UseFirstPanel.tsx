import { useState } from 'react';
import { Clock, CookingPot, TriangleAlert } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import type { PreparedDish } from '@/src/lib/preparedDishes';
import type { UseFirstItem } from '@/src/lib/useFirst';
import type { PantryLot } from '@/src/lib/pantryLots';

const VISIBLE = 5;

/** A compact list of what should be eaten or used first. Expired rows sit apart and are only offered for write-off. */
export function UseFirstPanel({ current, expired, lotLabel, dishTitle, onLots, onUseDish, onRecipe }: {
  current: readonly UseFirstItem[];
  expired: readonly UseFirstItem[];
  lotLabel: (product: string, lot: PantryLot) => string;
  dishTitle: (dish: PreparedDish) => string;
  onLots: (product: string, label: string, trigger: HTMLButtonElement) => void;
  onUseDish: (dish: PreparedDish, trigger: HTMLButtonElement) => void;
  onRecipe: (recipeId: string) => void;
}) {
  const { t } = useSettings();
  const [all, setAll] = useState(false);
  if (!current.length && !expired.length) return null;
  const shown = all ? current : current.slice(0, VISIBLE);

  function row(item: UseFirstItem) {
    if (item.kind === 'lot') {
      const label = lotLabel(item.product, item.lot);
      const { expiresOn, openedOn } = item.lot;
      const note = item.status === 'expired' ? t(`Термін минув ${expiresOn}`, `Expired ${expiresOn}`)
        : item.status === 'today' ? t('Термін спливає сьогодні', 'Expires today')
          : item.status === 'soon' ? t(`Придатний до ${expiresOn}`, `Use by ${expiresOn}`) : t('Відкрите пакування', 'Opened pack');
      return <li key={item.lot.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <div className="min-w-0 flex-1 text-sm">
          <p className="break-words font-semibold">{label}</p>
          <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {note}
            {openedOn && item.status !== 'opened' && <> · <span className="font-semibold">{t(`відкрито ${openedOn}`, `opened ${openedOn}`)}</span></>}
            {openedOn && item.status === 'opened' && <> · {openedOn}</>}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" aria-label={t(`Деталі партії · ${label}`, `Lot details · ${label}`)}
          onClick={(event) => onLots(item.product, label, event.currentTarget)}>{t('Партії', 'Lots')}</Button>
      </li>;
    }
    const { dish, left, status } = item;
    const title = dishTitle(dish);
    const note = status === 'expired' ? t(`Дата «вжити до» минула: ${dish.expiresOn}`, `Use-by date passed: ${dish.expiresOn}`)
      : status === 'today' ? t('Вжити сьогодні', 'Use today')
        : status === 'soon' || dish.expiresOn ? t(`Вжити до ${dish.expiresOn}`, `Use by ${dish.expiresOn}`)
          : status === 'check' ? t(`Приготовано ${dish.cookedOn} — перевірте перед вживанням`, `Cooked ${dish.cookedOn} — check before eating`)
            : t(`Приготовано ${dish.cookedOn}`, `Cooked ${dish.cookedOn}`);
    return <li key={dish.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words font-semibold">{title}</p>
        <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
          {t('Готова страва', 'Prepared dish')} · {t(`порцій: ${left}`, `servings: ${left}`)} · {note}
        </p>
      </div>
      {dish.recipeId && <Button type="button" variant="ghost" size="sm" onClick={() => onRecipe(dish.recipeId!)}>{t('Рецепт', 'Recipe')}</Button>}
      <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" aria-label={status === 'expired' ? t(`Списати · ${title}`, `Write off · ${title}`) : t(`Використати · ${title}`, `Use · ${title}`)}
        onClick={(event) => onUseDish(dish, event.currentTarget)}>{status === 'expired' ? t('Списати', 'Write off') : t('Використати', 'Use')}</Button>
    </li>;
  }

  return <section aria-labelledby="use-first-title" className="mt-6 rounded-2xl border border-[#D2DDD4] bg-[#FDFCFA] dark:border-[#3A4B3E] dark:bg-[#181F1A]">
    <div className="flex items-center gap-2 border-b border-[#E3EAE4] px-4 py-3 dark:border-[#2A372D]">
      <Clock className="size-4 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
      <h2 id="use-first-title" className="text-sm font-semibold">{t('Використати першими', 'Use first')}</h2>
      <span className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('спершу найближчі дати', 'nearest dates first')}</span>
    </div>
    {current.length > 0 ? <ul className="divide-y divide-[#E3EAE4] dark:divide-[#2A372D]">{shown.map(row)}</ul>
      : <p className="px-4 py-3 text-sm text-[#5C695F] dark:text-[#A9B8AC]">{t('Немає продуктів, що скоро зіпсуються.', 'Nothing is about to expire.')}</p>}
    {current.length > VISIBLE && <div className="border-t border-[#E3EAE4] px-2 py-1 dark:border-[#2A372D]">
      <Button type="button" variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? t('Згорнути', 'Show less') : t(`Показати всі (${current.length})`, `Show all (${current.length})`)}
      </Button>
    </div>}
    {expired.length > 0 && <details className="border-t border-[#E3EAE4] dark:border-[#2A372D]">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-semibold text-[#8E4234] dark:text-[#F0A698]">
        <TriangleAlert className="size-4" aria-hidden="true" />{t(`Прострочене (${expired.length}) — не для приготування`, `Expired (${expired.length}) — not for cooking`)}
      </summary>
      <ul className="divide-y divide-[#E3EAE4] dark:divide-[#2A372D]">{expired.map(row)}</ul>
    </details>}
    <p className="flex items-center gap-1.5 border-t border-[#E3EAE4] px-4 py-2 text-xs text-[#5C695F] dark:border-[#2A372D] dark:text-[#A9B8AC]">
      <CookingPot className="size-3.5" aria-hidden="true" />
      {t('Дати — лише ті, що ви вказали. Без дати застосунок не вгадує термін придатності.', 'Only dates you entered are shown. Without one, the app does not guess an expiry date.')}
    </p>
  </section>;
}
