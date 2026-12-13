import { useMemo } from 'react';
import { useSettings } from '@/src/context/SettingsContext';
import { getIngredient } from '@/src/data/ingredients';
import type { PantryStock } from '@/src/data/pantryStock';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import { GroceryQuantities } from '@/src/components/shopping/GroceryQuantities';
import { type DatedPantry, calculateGroceries } from '@/src/lib/groceryRequirements';
import { createGroceryQuote } from '@/src/lib/menuBudget';
import { estimateMenuIngredientCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { estimateIngredientShortage } from '@/src/lib/shoppingBudget';
import type { RecipeSummary } from '@/src/types/navigation';
import type { SupermarketInfo } from '@/src/types/supermarket';

export function RecipePriceBreakdown({ recipe, servings, stock, dated, store }: {
  recipe: RecipeSummary; servings: number; stock: Readonly<Record<string, PantryStock>>; dated?: DatedPantry; store: SupermarketInfo;
}) {
  const { language, t } = useSettings();
  const { cooking, shortage, checkout, purchases } = useMemo(() => {
    const selection = [{ recipe, servings }];
    const groceries = calculateGroceries(selection, stock, store, dated);
    return {
      cooking: estimateMenuIngredientCost(selection, getRecipePriceIndex(store)),
      shortage: estimateIngredientShortage(groceries.needs, store, stock, {}),
      checkout: createGroceryQuote(stock, store)(groceries),
      purchases: groceries.purchases,
    };
  }, [recipe, servings, stock, store, dated]);
  const money = (value: number, unpriced: number) => unpriced && !value
    ? t('Потрібно уточнити', 'Needs confirmation')
    : `${unpriced ? t('Від', 'From') : '≈'} ${formatBudgetMoney(value, language)}`;
  const rows = [
    [t('Використані інгредієнти', 'Ingredients used'), cooking.amountUah, cooking.unpriced],
    [t('Одна порція', 'One serving'), cooking.perServingUah ?? 0, cooking.unpriced],
    [t('Відсутня кількість після віднімання запасів', 'Missing quantities after pantry stock'), shortage.amountUah, shortage.unpriced],
    [t('Цілі упаковки до покупки', 'Whole packs to buy'), checkout.basketUah, checkout.basketUnpriced],
  ] as const;

  return <details className="mt-4 rounded-xl border border-[#E3EAE4] p-3 text-sm dark:border-[#2A372D]">
    <summary className="cursor-pointer font-semibold">{t('Вартість страви та покупок', 'Recipe and shopping costs')} · {store.name}</summary>
    <dl className="mt-2 space-y-2">
      {rows.map(([label, value, unpriced]) => <div key={label} className="flex flex-wrap justify-between gap-x-2">
        <dt>{label}</dt><dd className="font-semibold tabular-nums">{money(value, unpriced)}</dd>
      </div>)}
    </dl>
    {(cooking.usesReference || checkout.basketReference > 0) && <p className="mt-2 text-xs">{t('Містить довідкові оцінки.', 'Includes reference estimates.')}</p>}
    {(cooking.unpriced > 0 || checkout.basketUnpriced > 0) && <p className="mt-2 text-xs">{t(
      'Для повної вартості уточніть відсутні ціни, кількості або фасування.',
      'The full cost depends on missing prices, quantities or pack sizes.',
    )}</p>}
    {purchases.length > 0 && <ul className="mt-2 divide-y divide-[#E3EAE4] dark:divide-[#2A372D]">
      {purchases.map(({ need, product, pack, quantity }) => {
        const ingredient = getIngredient(need.pantryId);
        return <li key={`${need.pantryId}-${pack.unit}`} className="py-2">
          <p className="mb-1 font-medium">{language === 'uk' ? ingredient?.label ?? product.name : ingredient?.labelEn ?? product.name}</p>
          <GroceryQuantities need={need} purchase={{ pack, quantity }} />
        </li>;
      })}
    </ul>}
  </details>;
}
