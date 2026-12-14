import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, Minus, Plus, Trash2 } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { STOREFRONTS } from '@/src/data/storefronts';
import { localizeProduct } from '@/src/data/translations';
import { ProductPriceSource } from '@/src/components/cook/ProductPriceSource';
import { GroceryQuantities } from '@/src/components/shopping/GroceryQuantities';
import { PantryStockStatus } from '@/src/components/shopping/PantryStockStatus';
import { ShoppingCheckControl } from '@/src/components/shopping/ShoppingCheckControl';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { getUnitPrice, type ShoppingListItemDetail } from '@/src/lib/shoppingBasket';
import { cn } from '@/src/lib/utils';
import type { SupermarketId } from '@/src/types/supermarket';

export const touchButton = 'inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:hover:bg-[#29362C]';
export const muted = 'text-[#5C695F] dark:text-[#A9B8AC]';
const names = new Map(HOME_PANTRY_ITEMS.map(({ id, label }) => [id, label]));

/** Expand/collapse control for a line's calculation details. */
export function DetailsToggle({ open, onToggle, controls, name }: { open: boolean; onToggle: () => void; controls: string; name: string }) {
  const { t } = useSettings();
  return <button type="button" aria-expanded={open} aria-controls={controls} onClick={onToggle}
    aria-label={`${t('Деталі', 'Details')} · ${name}`} className={cn(touchButton, muted)}>
    <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
  </button>;
}

/**
 * A shopping line: by default only the name, the amount still needed, the approximate cost, the purchase state and
 * any warning. The calculation, packs, price sources and quantity controls stay one tap away.
 */
export function ShoppingProductRow({ item, storeId, compact, children }: { item: ShoppingListItemDetail; storeId: SupermarketId; compact: boolean; children?: ReactNode }) {
  const { language, t } = useSettings();
  const { plannedSubstitutes, addItem, setQuantity, removeItem, toggleChecked } = useCart();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const { product, quantity, lineTotalUah, checked, planned, requested } = item;
  const localized = localizeProduct(product, language);
  const unitPrice = getUnitPrice(product);
  const priceUnits = { kg: t('кг', 'kg'), l: t('л', 'L'), piece: t('шт.', 'pc') };
  const substitutes = plannedSubstitutes.get(product.pantryMatchId);
  const money = (value: number) => formatBudgetMoney(value, language);
  const amount = (value: Parameters<typeof formatIngredientAmount>[0]) => formatIngredientAmount(value, language, 'measured');
  const reference = !product.priceSource;
  const indent = compact ? 'ml-11' : 'ml-9';
  const needed = planned?.need.required ?? requested;
  const shortage = planned?.need.shortage;
  const packs = planned ? `${quantity} × ${amount(planned.pack)}` : `${quantity} × ${localized.unit}`;

  return (
    <li className={cn(compact ? 'py-1.5' : 'py-2.5', checked && compact && 'opacity-80')}>
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <ShoppingCheckControl name={localized.name} checked={checked} compact={compact} onToggle={() => toggleChecked(product.id)}>
            <span className="min-w-0 flex-1">
              <span className={cn('block break-words text-sm font-semibold', checked && 'text-[#627267] line-through dark:text-[#A9B8AC]')}>
                {localized.name}
              </span>
              <span className={cn('block text-xs tabular-nums', muted)}>
                {needed && <><span>{t('Потрібно', 'Required')}</span>{' '}
                  <strong className="whitespace-nowrap font-semibold text-[#222B24] dark:text-[#F1F5F1]">{amount(needed)}</strong>
                  {shortage && shortage.value !== needed.value && <> · <span className="whitespace-nowrap">{t('докупити', 'buy')} {amount(shortage)}</span></>}
                  {' · '}</>}
                <span className="whitespace-nowrap">{packs}</span>
              </span>
            </span>
          </ShoppingCheckControl>
        </div>
        <span className="shrink-0 pl-1 text-right text-sm font-semibold tabular-nums text-[#487253] dark:text-[#9AC9A6]">
          {reference && <span className="sr-only">{t('орієнтовно', 'approximately')} </span>}
          {reference && <span aria-hidden="true">≈ </span>}{money(lineTotalUah)}
        </span>
        <DetailsToggle open={open} onToggle={() => setOpen(!open)} controls={detailsId} name={localized.name} />
      </div>
      {reference && <p className={cn('text-xs', indent, muted)}>{t('Довідкова оцінка ціни', 'Reference price estimate')}</p>}
      {substitutes && substitutes.size > 0 && <div className={cn('space-y-1 text-xs text-[#487253] dark:text-[#9AC9A6]', indent)}>
        {[...substitutes].map(([rule, label]) => <p key={rule}>{t('Для заміни оберіть', 'For the substitution, choose')} · {label[language]}</p>)}
      </div>}
      {planned?.need.unknownStock && !checked && <PantryStockStatus pantryId={product.pantryMatchId} compact={compact} />}
      <div id={detailsId} hidden={!open} className={cn('mt-1 space-y-1.5 rounded-xl bg-[#F5F8F5] p-2.5 dark:bg-[#1C241E]', indent)}>
        {open && <>
          {planned && <GroceryQuantities need={planned.need} purchase={{ pack: planned.pack, quantity }} />}
          {requested && (!planned || planned.need.shortage.value !== requested.value) && (
            <p className={cn('text-xs tabular-nums', muted)}>
              {planned ? t('Вибрана кількість', 'Selected quantity') : t('Потрібно', 'Required')}{' '}
              <strong>{amount(requested)}</strong>
            </p>
          )}
          <p className={cn('text-xs tabular-nums', muted)}>
            {t('Упаковка', 'Pack')} {localized.unit} · {money(localized.priceUah)}
            {unitPrice && ` · ${money(unitPrice.priceUah)}/${priceUnits[unitPrice.unit]}`}
          </p>
          <div className={cn('flex flex-wrap items-center gap-x-3 text-xs', muted)}>
            <span className="inline-flex min-h-11 items-center"><ProductPriceSource source={product.priceSource} brandId={product.retailProduct?.brandId}
              lastPrice={product.lastRecordedPrice} priceUah={product.priceUah} /></span>
            <a href={STOREFRONTS[storeId].search(names.get(product.pantryMatchId) ?? product.name)}
              target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-2"
              aria-label={`${t('Знайти в магазині', 'Find in store')} · ${localized.name}`}>{t('Знайти в магазині', 'Find in store')}</a>
          </div>
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className={cn('text-xs', muted)}>{t('Упаковок', 'Packs')}</span>
            <div className="flex items-center rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#2A372D] dark:bg-[#181F1A]">
              <button type="button" aria-label={`${t('Зменшити кількість:', 'Decrease quantity:')} ${localized.name}`}
                onClick={() => setQuantity(product.id, quantity - 1)} className={touchButton}>
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span className="min-w-6 text-center text-sm font-semibold">{quantity}</span>
              <button type="button" aria-label={`${t('Збільшити кількість:', 'Increase quantity:')} ${localized.name}`}
                onClick={() => addItem(product.id)} className={touchButton}>
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
            {!compact && <button type="button" aria-label={`${t('Прибрати зі списку:', 'Remove from list:')} ${localized.name}`}
              onClick={() => removeItem(product.id)} className={cn(touchButton, 'ml-auto text-[#627267] hover:text-[#B94A3E] dark:text-[#A9B8AC]')}>
              <Trash2 className="size-4" aria-hidden="true" />
            </button>}
          </div>
        </>}
      </div>
      {children}
    </li>
  );
}
