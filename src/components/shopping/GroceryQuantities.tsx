import { useSettings } from '@/src/context/SettingsContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizePantryItem } from '@/src/data/translations';
import type { GroceryNeed, GroceryPurchase } from '@/src/lib/groceryRequirements';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { getPackRemainder } from '@/src/lib/shoppingBasket';

const pantryItems = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));

export function GroceryQuantities({
  need,
  purchase,
}: {
  need: GroceryNeed;
  purchase?: { pack: GroceryPurchase['pack']; quantity: number };
}) {
  const { language, t } = useSettings();
  const amount = (value: GroceryNeed['required']) => formatIngredientAmount(value, language, 'measured');
  const unknown = need.unknownStock ? t('Кількість у запасах потребує уточнення.', 'Your pantry quantity needs confirmation.') : null;
  const remainder = purchase && need.shortage ? getPackRemainder(need.shortage, purchase.pack, purchase.quantity) : null;

  if (!need.required) return <p className="text-xs">{amount(null)} {unknown}</p>;

  return (
    <dl className="space-y-0.5 text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
      <div className="flex flex-wrap gap-x-1">
        <dt>{t('Потрібно', 'Required')}</dt>
        <dd className="font-medium text-[#222B24] dark:text-[#F1F5F1]">{amount(need.required)}</dd>
      </div>
      <div className="flex flex-wrap gap-x-1">
        <dt>{t('Докупити', 'Still needed')}</dt>
        <dd className="font-medium text-[#222B24] dark:text-[#F1F5F1]">
          {need.manualReview ? t('Потрібно уточнити', 'Needs confirmation')
            : need.shortage?.value === 0 ? t('Є вдома', 'In pantry') : amount(need.shortage)}
        </dd>
      </div>
      {unknown && <div className="pt-0.5"><dt className="sr-only">{t('Домашні запаси', 'Pantry stock')}</dt><dd>{unknown}</dd></div>}
      {purchase && (
        <div className="flex flex-wrap gap-x-1">
          <dt>{t('До покупки', 'Buying')}</dt>
          <dd className="font-medium text-[#222B24] dark:text-[#F1F5F1]">
            {purchase.quantity} × {amount(purchase.pack)}
            {purchase.quantity > 1 && ` · ${amount({
              ...purchase.pack,
              value: purchase.pack.value * purchase.quantity,
            })}`}
          </dd>
        </div>
      )}
      {remainder && remainder.value > 0 && <div className="flex flex-wrap gap-x-1">
        <dt>{t('Залишиться з покупки', 'Left from the purchase')}</dt>
        <dd>{amount(remainder)}</dd>
      </div>}
    </dl>
  );
}

export function GroceryNeedsList({ needs, className, showReviewReason = false }: { needs: GroceryNeed[]; className: string; showReviewReason?: boolean }) {
  const { language, t } = useSettings();
  const reason = {
    'no-price': t('Ціни для цієї мережі немає', 'No price for this store'),
    'incompatible-pack': t('Упаковка має несумісну одиницю або форму продукту', 'The pack uses an incompatible unit or product form'),
    quantity: t('Кількість потрібно уточнити', 'Quantity needs confirmation'),
  };
  return (
    <ul className={className}>
      {needs.map((need) => {
        const item = pantryItems.get(need.pantryId);
        return (
          <li key={`${need.pantryId}-${need.manualReview ? 'review' : 'known'}-${need.required?.unit ?? 'taste'}`} className="py-2">
            <p className="mb-1 text-sm font-medium text-[#222B24] dark:text-[#F1F5F1]">
              {need.label?.[language] ?? (item ? localizePantryItem(item, language).label : need.pantryId)}
            </p>
            <GroceryQuantities need={need} />
            {showReviewReason && need.reviewReason && <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">{reason[need.reviewReason]}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export function GroceryReview({
  needs,
  storeSelected = true,
}: {
  needs: GroceryNeed[];
  storeSelected?: boolean;
}) {
  const { t } = useSettings();
  if (needs.length === 0) return null;

  return (
    <details className="rounded-2xl border border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-[#222B24] dark:text-[#F1F5F1]">
        {storeSelected
          ? t('Потрібно уточнити вручну', 'Review manually')
          : t('Що може знадобитися', 'What you may still need')}{' '}({needs.length})
      </summary>
      {storeSelected && (
        <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
          {t(
            'Для цих позицій бракує ціни, сумісної упаковки або точної кількості в рецепті.',
            'These ingredients need a price, a compatible pack size, or a measured amount in the recipe.'
          )}
        </p>
      )}
      <GroceryNeedsList needs={needs} showReviewReason={storeSelected} className="mt-2 divide-y divide-[#E3EAE4] dark:divide-[#2A372D]" />
    </details>
  );
}
