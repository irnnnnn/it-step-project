import { useState } from 'react';
import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { PRODUCT_CATEGORY_EN } from '@/src/data/translations';
import { STOREFRONTS } from '@/src/data/storefronts';
import { Button } from '@/src/components/ui/button';
import type { CustomShoppingItem } from '@/src/lib/shoppingBasket';
import type { SupermarketId } from '@/src/types/supermarket';
import { cn } from '@/src/lib/utils';

export const shoppingCategories = [...Object.keys(PRODUCT_CATEGORY_EN), 'Інше'] as CustomShoppingItem['category'][];

const fieldClass = 'h-10 w-full min-w-0 rounded-lg border border-[#D2DDD4] bg-[#FDFCFA] px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const iconClass = 'flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:hover:bg-[#29362C]';

export function CustomShoppingProductForm() {
  const { language, t } = useSettings();
  const { addCustomItem } = useCart();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CustomShoppingItem['category']>('Інше');
  const [quantity, setQuantity] = useState('1');
  const count = Number(quantity);

  return (
    <details className="rounded-3xl border border-[#E3EAE4] bg-[#FDFCFA] p-5 dark:border-[#2A372D] dark:bg-[#181F1A] sm:p-6">
      <summary className="cursor-pointer font-serif text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
        {t('Додати власний товар', 'Add a custom item')}
      </summary>
      <form className="mt-3 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        addCustomItem({ name, category, quantity: count });
        setName('');
        setQuantity('1');
      }}>
        <label className="block text-xs font-semibold">
          {t('Назва товару', 'Item name')}
          <input className={`mt-1 ${fieldClass}`} required value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2.5">
          <label className="block min-w-0 text-xs font-semibold">
            {t('Категорія', 'Category')}
            <select className={`mt-1 ${fieldClass}`} value={category} onChange={(event) => {
              const selected = shoppingCategories.find((item) => item === event.target.value);
              if (selected) setCategory(selected);
            }}>
              {shoppingCategories.map((item) => <option key={item} value={item}>
                {item === 'Інше' ? t('Інше', 'Other') : language === 'uk' ? item : PRODUCT_CATEGORY_EN[item]}
              </option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold">
            {t('Кількість', 'Quantity')}
            <input type="number" min="1" step="1" className={`mt-1 ${fieldClass}`} required value={quantity}
              onChange={(event) => setQuantity(event.target.value)} />
          </label>
        </div>
        <Button type="submit" size="sm" className="w-full" disabled={!name.trim() || !Number.isSafeInteger(count) || count < 1}>
          <Plus className="size-4" aria-hidden="true" />
          {t('Додати власну позицію', 'Add custom item')}
        </Button>
      </form>
    </details>
  );
}

export function CustomShoppingProductRow({ item, storeId }: { item: CustomShoppingItem; storeId: SupermarketId }) {
  const { t } = useSettings();
  const { updateCustomItem, removeCustomItem } = useCart();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-1">
        <button type="button" aria-pressed={item.checked} onClick={() => updateCustomItem(item.id, { checked: !item.checked })}
          className="flex max-w-full cursor-pointer items-center gap-3.5 rounded-lg text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
          <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-lg border',
            item.checked ? 'border-[#568362] bg-[#568362] text-white' : 'border-[#C2D1C5] dark:border-[#3A4B3E]')}>
            {item.checked && <Check className="size-3.5" aria-hidden="true" />}
          </span>
          <span className={cn('min-w-0 break-words', item.checked && 'line-through')}>{item.name}</span>
        </button>
        <div className="ml-[2.375rem] mt-1 flex flex-wrap gap-x-2.5 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
          <span>{t('Власний товар · ціна невідома', 'Custom item · price unknown')}</span>
          <a href={STOREFRONTS[storeId].search(item.name)} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {t('Знайти в магазині', 'Find in store')}
          </a>
        </div>
      </div>
      <div className="flex items-center gap-1 tabular-nums">
        <button type="button" disabled={item.quantity <= 1} className={`${iconClass} disabled:opacity-40`}
          aria-label={`${t('Зменшити кількість', 'Decrease quantity')} · ${item.name}`}
          onClick={() => updateCustomItem(item.id, { quantity: item.quantity - 1, checked: false })}>
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span className="min-w-6 text-center text-xs font-semibold">{item.quantity}</span>
        <button type="button" className={iconClass} aria-label={`${t('Збільшити кількість', 'Increase quantity')} · ${item.name}`}
          onClick={() => updateCustomItem(item.id, { quantity: item.quantity + 1, checked: false })}>
          <Plus className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={iconClass} aria-label={`${t('Прибрати зі списку', 'Remove from list')} · ${item.name}`}
          onClick={() => removeCustomItem(item.id)}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
