import { useState, type ReactNode } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { STOREFRONTS } from '@/src/data/storefronts';
import { Button } from '@/src/components/ui/button';
import { ShoppingCheckControl } from '@/src/components/shopping/ShoppingCheckControl';
import { shoppingGroups } from '@/src/lib/shoppingCategories';
import { isPackageCount, MAX_PACKAGES } from '@/src/lib/domainValidation';
import type { CustomShoppingItem } from '@/src/lib/shoppingBasket';
import type { SupermarketId } from '@/src/types/supermarket';
import { cn } from '@/src/lib/utils';

const fieldClass = 'h-10 w-full min-w-0 rounded-lg border border-[#D2DDD4] bg-[#FDFCFA] px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const iconClass = 'flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:hover:bg-[#29362C]';

export function CustomShoppingProductForm({ compact = false }: { compact?: boolean }) {
  const { language, t } = useSettings();
  const { addCustomItem } = useCart();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CustomShoppingItem['category']>('Інше');
  const [quantity, setQuantity] = useState('1');
  const count = Number(quantity);

  return (
    <details className={cn('rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#2A372D] dark:bg-[#181F1A]',
      compact ? 'p-3' : 'p-5 sm:p-6')}>
      <summary className="cursor-pointer font-serif text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]">
        {t('Додати власний товар', 'Add a custom item')}
      </summary>
      <form className="mt-3 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || !isPackageCount(count, 1)) return;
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
              const selected = shoppingGroups.find(({ value }) => value === event.target.value)?.value;
              if (selected) setCategory(selected);
            }}>
              {shoppingGroups.map((group) => <option key={group.value} value={group.value}>
                {group[language]}
              </option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold">
            {t('Кількість', 'Quantity')}
            <input type="number" min="1" max={MAX_PACKAGES} step="1" className={`mt-1 ${fieldClass}`} required value={quantity}
              onChange={(event) => setQuantity(event.target.value)} />
          </label>
        </div>
        <Button type="submit" size="sm" className="w-full" disabled={!name.trim() || !isPackageCount(count, 1)}>
          <Plus className="size-4" aria-hidden="true" />
          {t('Додати власну позицію', 'Add custom item')}
        </Button>
      </form>
    </details>
  );
}

export function CustomShoppingProductRow({ item, storeId, compact = false, children }: { item: CustomShoppingItem; storeId: SupermarketId; compact?: boolean; children?: ReactNode }) {
  const { t } = useSettings();
  const { updateCustomItem, removeCustomItem } = useCart();
  const buttonClass = iconClass;
  return (
    <li className={cn('flex flex-wrap items-center justify-between gap-x-3 gap-y-1', compact ? 'py-1.5' : 'py-2.5')}>
      <div className="min-w-0 flex-[1_1_12rem]">
        <ShoppingCheckControl name={item.name} checked={item.checked} compact={compact}
          onToggle={() => updateCustomItem(item.id, { checked: !item.checked })}>
          <span className={cn('min-w-0 break-words text-sm font-medium', item.checked && 'line-through')}>{item.name}</span>
        </ShoppingCheckControl>
        <div className={cn('flex flex-wrap items-center gap-x-2.5 text-xs text-[#5C695F] dark:text-[#A9B8AC]', compact ? 'ml-11' : 'ml-9')}>
          <span>{t('Власний товар · ціна невідома', 'Custom item · price unknown')}</span>
          {!compact && <a href={STOREFRONTS[storeId].search(item.name)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-2">
            {t('Знайти в магазині', 'Find in store')}
          </a>}
        </div>
      </div>
      <div className="ml-auto flex items-center gap-1 tabular-nums">
        <button type="button" disabled={item.quantity <= 1} className={`${buttonClass} disabled:opacity-40`}
          aria-label={`${t('Зменшити кількість', 'Decrease quantity')} · ${item.name}`}
          onClick={() => updateCustomItem(item.id, { quantity: item.quantity - 1, checked: false })}>
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span className="min-w-6 text-center text-xs font-semibold">{item.quantity}</span>
        <button type="button" disabled={item.quantity >= MAX_PACKAGES} className={`${buttonClass} disabled:opacity-40`} aria-label={`${t('Збільшити кількість', 'Increase quantity')} · ${item.name}`}
          onClick={() => updateCustomItem(item.id, { quantity: item.quantity + 1, checked: false })}>
          <Plus className="size-4" aria-hidden="true" />
        </button>
        {!compact && <button type="button" className={iconClass} aria-label={`${t('Прибрати зі списку', 'Remove from list')} · ${item.name}`}
          onClick={() => removeCustomItem(item.id)}>
          <Trash2 className="size-4" aria-hidden="true" />
        </button>}
      </div>
      {children && <div className="basis-full">{children}</div>}
    </li>
  );
}
