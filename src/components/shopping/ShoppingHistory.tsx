import { useState } from 'react';
import { History } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { getStoreById } from '@/src/data/supermarkets';
import { localizePantryItem, localizeStore } from '@/src/data/translations';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import { Button } from '@/src/components/ui/button';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { summarizeTrip, type ShoppingTrip } from '@/src/lib/shoppingTrips';
import { cn } from '@/src/lib/utils';

const muted = 'text-[#5C695F] dark:text-[#A9B8AC]';
const pantryItems = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));

/** Completed trips. History is read-only: repeating a trip only adds items to the list, never to the pantry. */
export function ShoppingHistory() {
  const { language, t } = useSettings();
  const { shoppingTrips, repeatTrip } = useCart();
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
  // Trip contents are rendered only while open, so a past purchase never reads as an item of the active list.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  if (!shoppingTrips.length) return null;
  const date = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00Z` : value)
    .toLocaleDateString(language === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' });
  const status = { none: t('Не перенесено в запаси', 'Not added to pantry'), partial: t('Частково перенесено в запаси', 'Partly added to pantry'),
    complete: t('Перенесено в запаси', 'Added to pantry') };

  async function repeat(trip: ShoppingTrip) {
    const result = await repeatTrip(trip.id);
    setNotice({ id: trip.id, text: result
      ? t(`Додано до списку: ${result.added}${result.present ? ` · вже у списку: ${result.present}` : ''}`,
        `Added to the list: ${result.added}${result.present ? ` · already listed: ${result.present}` : ''}`)
      : t('Не вдалося створити список. Спробуйте ще раз.', 'Could not create the list. Try again.') });
  }

  return (
    <section aria-labelledby="shopping-history-title" className="rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] p-3 sm:p-5 dark:border-[#2A372D] dark:bg-[#181F1A]">
      <h2 id="shopping-history-title" className="flex items-center gap-2 font-serif text-xl font-semibold">
        <History className="size-5 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />{t('Історія покупок', 'Purchase history')}
      </h2>
      <ul className="mt-2 divide-y divide-[#E3EAE4] dark:divide-[#2A372D]">
        {shoppingTrips.map((trip) => {
          const summary = summarizeTrip(trip);
          const store = getStoreById(trip.storeId);
          const title = `${date(trip.purchasedOn ?? trip.completedAt)}${store ? ` · ${localizeStore(store, language).name}` : ''}`;
          return <li key={trip.id} className="py-2">
            <details onToggle={(event) => {
              const expanded = event.currentTarget.open;
              setOpen((previous) => {
                const next = new Set(previous);
                if (expanded) next.add(trip.id);
                else next.delete(trip.id);
                return next;
              });
            }}>
              <summary className="cursor-pointer rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
                <span className="font-semibold">{title}</span>
                <span className={cn('block text-xs tabular-nums', muted)}>
                  {t(`Позицій: ${trip.items.length}`, `Items: ${trip.items.length}`)}
                  {' · '}{summary.unknownPrices === trip.items.length ? t('сума невідома', 'total unknown')
                    : `${t('сплачено', 'paid')} ${formatBudgetMoney(summary.totalKopecks / 100, language)}`}
                  {summary.unknownPrices > 0 && summary.unknownPrices < trip.items.length && t(` · без ціни: ${summary.unknownPrices}`, ` · no price: ${summary.unknownPrices}`)}
                  {' · '}{status[summary.status]}
                </span>
              </summary>
              {open.has(trip.id) && <>
              <ul className="mt-1 space-y-1 text-sm">
                {trip.items.map((item, index) => <li key={index} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 break-words">{language === 'en' && item.pantryId && pantryItems.has(item.pantryId)
                    ? localizePantryItem(pantryItems.get(item.pantryId)!, 'en').label : item.name}
                    {item.amount && <span className={cn('text-xs', muted)}> · {formatIngredientAmount(item.amount, language, 'measured')}</span>}
                    {!item.amount && item.packages && <span className={cn('text-xs', muted)}> × {item.packages}</span>}
                  </span>
                  <span className="tabular-nums">
                    {item.totalKopecks === null ? <span className={muted}>{t('ціна невідома', 'price unknown')}</span>
                      : formatBudgetMoney(item.totalKopecks / 100, language)}
                    <span className={cn('block text-right text-xs', muted)}>{item.transferred ? t('у запасах', 'in pantry') : t('не перенесено', 'not transferred')}</span>
                  </span>
                </li>)}
              </ul>
              <Button type="button" variant="secondary" size="sm" className="mt-2 min-h-11" onClick={() => { void repeat(trip); }}>
                {t('Створити список із цієї покупки', 'Create a list from this trip')}
              </Button>
              </>}
              {notice?.id === trip.id && <p role="status" className="mt-1 text-xs">{notice.text}</p>}
            </details>
          </li>;
        })}
      </ul>
      <p className={cn('mt-2 text-xs', muted)}>{t('Минулі покупки не додаються до запасів повторно.', 'Past purchases are never added to the pantry again.')}</p>
    </section>
  );
}
