import type { ReactNode } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { PantryStockStatus } from '@/src/components/shopping/PantryStockStatus';
import { ShoppingCheckControl } from '@/src/components/shopping/ShoppingCheckControl';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { cn } from '@/src/lib/utils';

type UnpricedRow = ReturnType<typeof useCart>['unpricedPurchaseRows'][number];

/** A planned ingredient with no matching price or pack: it is still bought, with the amount it needs. */
export function UnpricedShoppingRow({ row, compact, children }: { row: UnpricedRow; compact: boolean; children?: ReactNode }) {
  const { language, t } = useSettings();
  const { plannedSubstitutes, toggleUnpricedPurchase } = useCart();
  const name = language === 'uk' ? row.title : row.titleEn ?? row.title;
  const substitutions = plannedSubstitutes.get(row.pantryId);
  const checked = Boolean(row.token);
  return <li className={compact ? 'py-1.5' : 'py-2.5'}>
    <ShoppingCheckControl name={name} checked={checked} compact={compact} onToggle={() => toggleUnpricedPurchase(row.id)}>
      <span className="min-w-0 break-words">
        <span className={cn('block text-sm font-semibold', checked && 'text-[#627267] line-through dark:text-[#A9B8AC]')}>{name}</span>
        <span className="block text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
          {row.need.shortage ? `${t('Докупити', 'Still needed')} ${formatIngredientAmount(row.need.shortage, language, 'measured')} · ` : ''}
          {t('Ціну або фасування уточніть у магазині', 'Check the price or pack size in store')}
        </span>
      </span>
    </ShoppingCheckControl>
    {substitutions && [...substitutions].map(([rule, label]) => <p key={rule}
      className={cn('text-xs text-[#487253] dark:text-[#9AC9A6]', compact ? 'ml-11' : 'ml-9')}>
      {t('Для заміни оберіть', 'For the substitution, choose')} · {label[language]}
    </p>)}
    {row.need.unknownStock && !checked && <PantryStockStatus pantryId={row.pantryId} compact={compact} />}
    {children}
  </li>;
}
