import { canonicalIngredientId, getIngredient } from '@/src/data/ingredients';
import { formatPantryQuantity, PANTRY_UNITS } from '@/src/data/pantryStock';
import { localizePantryItem } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import type { UnmatchedPantryStock as UnmatchedStock } from '@/src/lib/pantryMigration';

export function UnmatchedPantryStock({ entries }: { entries: readonly UnmatchedStock[] }) {
  const { language, t } = useSettings();
  if (!entries.length) return null;

  return (
    <details className="mt-4 rounded-xl border border-[#E3EAE4] px-4 py-3 text-sm dark:border-[#2A372D]">
      <summary className="cursor-pointer font-medium">
        {t('Запаси, які потребують уточнення', 'Pantry records to review')} ({entries.length})
      </summary>
      <p className="mt-2">{t('Ці залишки збережено окремо, бо їх не вдалося однозначно зіставити. За потреби додайте уточнену кількість у запаси.',
        'These quantities were kept separately because they could not be matched unambiguously. Add the confirmed quantity to your pantry when ready.')}</p>
      <ul className="mt-2 space-y-1">
        {entries.map(({ previousId, stock }) => {
          const item = getIngredient(canonicalIngredientId(previousId));
          const name = item ? localizePantryItem(item, language).label : previousId;
          return <li key={previousId}>{name} · {stock.quantity === null
            ? t('Кількість не вказано', 'Quantity not specified')
            : `${formatPantryQuantity(stock.quantity, language)} ${PANTRY_UNITS[stock.unit][language]}`}</li>;
        })}
      </ul>
    </details>
  );
}
