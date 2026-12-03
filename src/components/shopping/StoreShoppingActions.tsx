import { useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { Button, buttonVariants } from '@/src/components/ui/button';
import { useSettings } from '@/src/context/SettingsContext';
import type { ShoppingListItemDetail } from '@/src/context/CartContext';
import type { CustomShoppingItem } from '@/src/lib/shoppingBasket';
import { STOREFRONTS } from '@/src/data/storefronts';
import type { SupermarketId } from '@/src/types/supermarket';

interface StoreShoppingActionsProps {
  storeId: SupermarketId;
  items: ShoppingListItemDetail[];
  customItems?: CustomShoppingItem[];
}

export function StoreShoppingActions({ storeId, items, customItems = [] }: StoreShoppingActionsProps) {
  const { t } = useSettings();
  const [copiedList, setCopiedList] = useState('');
  const [showManualCopy, setShowManualCopy] = useState(false);
  const list = [
    ...items.map(({ product, quantity }) => `${product.name} — ${quantity} × ${product.unit}`),
    ...customItems.map(({ name, quantity }) => `${name} — ${quantity}`),
  ].join('\n');

  async function copyList() {
    try {
      await navigator.clipboard.writeText(list);
      setCopiedList(list);
      setShowManualCopy(false);
    } catch {
      setCopiedList('');
      setShowManualCopy(true);
    }
  }

  return (
    <div className="mt-4 space-y-2 border-t border-[#D2DDD4] dark:border-[#3A4B3E] pt-4">
      <a
        href={STOREFRONTS[storeId].url}
        target="_blank"
        rel="noreferrer"
        aria-describedby="store-shopping-help"
        className={buttonVariants({ className: 'h-auto min-h-11 w-full whitespace-normal px-4 text-center' })}
      >
        {t('Перейти на сайт магазину', 'Go to store website')}
        <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
      </a>
      <Button type="button" variant="outline" className="w-full whitespace-normal px-3" onClick={copyList}>
        <Copy className="size-4 shrink-0" aria-hidden="true" />
        {t('Скопіювати товари для магазину', 'Copy items for the store')}
      </Button>
      <p id="store-shopping-help" className="text-xs leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
        {storeId === 'varus'
          ? t(
            'На сайті VARUS натисніть «Збери кошик за пару кліків» і вставте список. Перевірте товари й кількість у кошику.',
            'On the VARUS website, open the shopping assistant and paste the list. Review the items and quantities in the basket.'
          )
          : t(
            'Відкрийте сайт магазину або пошук біля товару й додайте потрібну кількість у кошик.',
            'Open the store website or use the search link beside each item, then add the quantities you need.'
          )}
      </p>
      <div role="status" className="text-xs text-[#222B24] dark:text-[#F1F5F1]">
        {copiedList === list && t('Товари й кількість скопійовано.', 'Items and quantities copied.')}
        {showManualCopy && t('Виділіть і скопіюйте список нижче.', 'Select and copy the list below.')}
      </div>
      {showManualCopy && (
        <textarea
          readOnly
          rows={4}
          value={list}
          onFocus={(event) => event.currentTarget.select()}
          aria-label={t('Товари й кількість', 'Items and quantities')}
          className="w-full rounded-xl border border-[#C2D1C5] dark:border-[#3A4B3E] bg-[#FDFCFA] dark:bg-[#181F1A] p-2 text-xs text-[#222B24] dark:text-[#F1F5F1]"
        />
      )}
    </div>
  );
}
