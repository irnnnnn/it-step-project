import type { ReactNode } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { STOREFRONTS } from '@/src/data/storefronts';
import { localizeProduct } from '@/src/data/translations';
import { ProductPriceSource } from '@/src/components/cook/ProductPriceSource';
import { GroceryQuantities } from '@/src/components/shopping/GroceryQuantities';
import { ShoppingCheckControl } from '@/src/components/shopping/ShoppingCheckControl';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { getUnitPrice, type ShoppingListItemDetail } from '@/src/lib/shoppingBasket';
import { cn } from '@/src/lib/utils';
import type { SupermarketId } from '@/src/types/supermarket';

const touchButton = 'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:hover:bg-[#29362C]';
const names = new Map(HOME_PANTRY_ITEMS.map(({ id, label }) => [id, label]));

export function ShoppingProductRow({ item, storeId, compact, children }: { item: ShoppingListItemDetail; storeId: SupermarketId; compact: boolean; children?: ReactNode }) {
  const { language, t } = useSettings();
  const { plannedSubstitutes, addItem, setQuantity, removeItem, toggleChecked } = useCart();
  const { product, quantity, lineTotalUah, checked, planned, requested } = item;
  const localized = localizeProduct(product, language);
  const unitPrice = getUnitPrice(product);
  const priceUnits = { kg: t('кг', 'kg'), l: t('л', 'L'), piece: t('шт.', 'pc') };
  const substitutes = plannedSubstitutes.get(product.pantryMatchId);
  const money = (value: number) => formatBudgetMoney(value, language);
  const buttonClass = cn(touchButton, compact ? 'size-11' : 'size-8');

  return (
    <li className={cn('flex flex-wrap items-center justify-between gap-x-3', compact ? 'gap-y-1 py-2' : 'gap-y-3 py-4')}>
      <div className={cn('min-w-0', compact ? 'flex-1 basis-52' : 'flex-[1_1_16rem]')}>
        <ShoppingCheckControl name={localized.name} checked={checked} compact={compact} onToggle={() => toggleChecked(product.id)}>
          <span className="min-w-0">
            <span className={cn('block break-words text-sm font-semibold', checked && 'text-[#627267] line-through dark:text-[#A9B8AC]')}>
              {localized.name}
            </span>
            <span className="block text-xs text-[#5C695F] tabular-nums dark:text-[#A9B8AC]">
              {t('Упаковка', 'Pack')} {localized.unit} · {money(localized.priceUah)}
              {unitPrice && ` · ${money(unitPrice.priceUah)}/${priceUnits[unitPrice.unit]}`}
            </span>
          </span>
        </ShoppingCheckControl>
        {substitutes && substitutes.size > 0 && <div className={cn('mt-1 space-y-1 text-xs text-[#487253] dark:text-[#9AC9A6]', compact ? 'ml-11' : 'ml-9')}>
          {[...substitutes].map(([rule, label]) => <p key={rule}>{t('Для заміни оберіть', 'For the substitution, choose')} · {label[language]}</p>)}
        </div>}
        {!compact && planned && <div className="ml-9 mt-2">
          <GroceryQuantities need={planned.need} purchase={{ pack: planned.pack, quantity }} />
        </div>}
        {!compact && requested && (!planned || planned.need.shortage.value !== requested.value) && (
          <p className="ml-9 mt-1 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
            {planned ? t('Вибрана кількість', 'Selected quantity') : t('Потрібно', 'Required')}{' '}
            <strong>{formatIngredientAmount(requested, language, 'measured')}</strong>
          </p>
        )}
        <div className={cn('mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]', compact ? 'ml-11' : 'ml-9')}>
          <ProductPriceSource source={product.priceSource} brandId={product.retailProduct?.brandId}
            lastPrice={product.lastRecordedPrice} priceUah={product.priceUah} />
          {!compact && <a href={STOREFRONTS[storeId].search(names.get(product.pantryMatchId) ?? product.name)}
            target="_blank" rel="noreferrer" className="underline underline-offset-2"
            aria-label={`${t('Знайти в магазині', 'Find in store')} · ${localized.name}`}>{t('Знайти в магазині', 'Find in store')}</a>}
        </div>
      </div>
      <div className={cn('flex flex-wrap items-center gap-2 tabular-nums', compact && 'ml-auto')}>
        <div className="flex items-center rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#2A372D] dark:bg-[#181F1A]">
          <button type="button" aria-label={`${t('Зменшити кількість:', 'Decrease quantity:')} ${localized.name}`}
            onClick={() => setQuantity(product.id, quantity - 1)} className={buttonClass}>
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span className="min-w-6 text-center text-xs font-semibold">{quantity}</span>
          <button type="button" aria-label={`${t('Збільшити кількість:', 'Increase quantity:')} ${localized.name}`}
            onClick={() => addItem(product.id)} className={buttonClass}>
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
        <span className="text-sm font-semibold text-[#487253] dark:text-[#9AC9A6]">{money(lineTotalUah)}</span>
        {!compact && <button type="button" aria-label={`${t('Прибрати зі списку:', 'Remove from list:')} ${localized.name}`}
          onClick={() => removeItem(product.id)} className={cn(buttonClass, 'text-[#627267] hover:text-[#B94A3E] dark:text-[#A9B8AC]')}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>}
      </div>
      {children && <div className="basis-full">{children}</div>}
    </li>
  );
}
