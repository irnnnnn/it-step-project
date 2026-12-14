import { useState, type FormEvent } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { PANTRY_UNITS, isPantryUnit } from '@/src/data/pantryStock';
import { Button } from '@/src/components/ui/button';
import { DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { CookingRating } from '@/src/components/recipes/CookingRating';
import { formatIngredientAmount, isValidServingCount, scaleIngredientAmount } from '@/src/lib/recipePortions';
import { convertInventoryQuantity, isInventoryQuantity, pantryItemIds, previewConsumption, type CookedDish, type IngredientUse, type InventoryUnit } from '@/src/lib/inventoryTransactions';
import type { RecipeSummary } from '@/src/types/navigation';
import { useCriticalAction } from '@/src/components/account/criticalMessages';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { PREPARED_STORAGE, type PreparedStorage } from '@/src/lib/preparedDishes';

const fieldClass = 'min-h-11 min-w-0 w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const pantryUnits = Object.keys(PANTRY_UNITS) as (keyof typeof PANTRY_UNITS)[];

export function CookingRecordForm({ recipe, attemptId, initialServings, menuEntryId, menuWeek, onSave, onCancel }: {
  recipe: RecipeSummary;
  attemptId: string;
  initialServings: number;
  menuEntryId?: string;
  menuWeek?: string;
  onSave: (dish: CookedDish) => void;
  onCancel: () => void;
}) {
  const { language, t } = useSettings();
  const { pantryStock, pantryDetails, pantryDay, pantryLots, recordCooking } = useCart();
  const [portionInput, setPortionInput] = useState(String(initialServings));
  const [edits, setEdits] = useState<Record<number, { quantity: string; unit: InventoryUnit }>>({});
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<[string, string] | null>(null);
  // Leftovers: part of the batch kept for later. The id is fixed per form so a repeated submit cannot add a second dish.
  const [leftoverId] = useState(newInventoryId);
  const [keepInput, setKeepInput] = useState('0');
  const [storage, setStorage] = useState<PreparedStorage>('fridge');
  const [expiresOn, setExpiresOn] = useState('');
  const critical = useCriticalAction('cook');
  const servings = Number(portionInput);
  const validServings = isValidServingCount(servings);
  const kept = Number(keepInput);
  const validKept = keepInput.trim() === '' || (Number.isInteger(kept) && kept >= 0 && (!validServings || kept <= servings));
  const keeping = validKept && kept > 0;
  const rows = recipe.ingredients.map((item, index) => {
    const amount = scaleIngredientAmount(item.amount, recipe.baseServings, validServings ? servings : initialServings);
    const originalUnit: InventoryUnit | undefined = amount?.unit === 'piece' ? 'pcs' : amount?.unit;
    const pantryId = item.measurementBasis ? undefined : item.ingredientId ?? item.pantryId;
    const unit = originalUnit ?? (pantryId ? pantryStock[pantryId]?.unit : undefined) ?? 'g';
    return { item, pantryId, originalUnit, unit: edits[index]?.unit ?? unit,
      quantity: edits[index]?.quantity ?? (amount ? String(amount.value) : '') };
  });
  const amounts: IngredientUse[] = rows.map(({ pantryId, unit, quantity }) => ({ pantryId,
    amount: Number(quantity) > 0 ? { value: Number(quantity), unit } : null }));
  const invalidAmount = rows.some(({ quantity, unit }) => quantity.trim() !== '' &&
    Number(quantity) !== 0 && !isInventoryQuantity(Number(quantity), unit));
  const preview = previewConsumption(pantryStock, amounts, { details: pantryDetails, today: pantryDay, lots: pantryLots });
  const summary = preview.lines.reduce((counts, { used, deducted, needsConfirmation }, index) => {
    if (used && deducted > 0) counts.deducted += 1;
    else if (used && !needsConfirmation && rows[index].pantryId && pantryItemIds.has(rows[index].pantryId!)) counts.missing += 1;
    if (used && deducted > 0 && deducted < used.value) counts.short += 1;
    return counts;
  }, { deducted: 0, short: 0, missing: 0 });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validServings || invalidAmount || !validKept || pending) return;
    setPending(true);
    setError(null);
    critical.begin();
    try {
      const saved = await recordCooking({ id: attemptId, recipeId: recipe.id, cookedAt: new Date().toISOString(), servings, rating, note: note.trim(),
        ...(menuEntryId && menuWeek ? { menuEntryId, menuWeek, menuSubstitutions: recipe.ingredientVariant?.applied ?? {} } : {}) },
        amounts, preview.deductions, keeping ? { id: leftoverId, servings: kept, storage, expiresOn: expiresOn || null } : undefined);
      if (saved) onSave(saved);
      else setError(critical.explain());
    } finally { setPending(false); }
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { void submit(event); }}>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-5 pt-5 sm:px-7">
        <div className="space-y-2 pr-12">
          <DialogTitle>{t('Позначити приготованим', 'Mark as cooked')}</DialogTitle>
          <DialogDescription>{recipe.title} · {t('Підтвердьте, скільки інгредієнтів ви використали. У кожному рядку показано, скільки буде списано із запасів.',
            'Confirm what you used. Each line shows how much will be deducted from your pantry.')}</DialogDescription>
        </div>
        <label className="block max-w-44 text-sm font-semibold">
          {t('Фактична кількість порцій', 'Actual servings')}
          <input className={`${fieldClass} mt-1`} type="number" inputMode="numeric" min="1" step="1" required value={portionInput}
            onChange={(event) => setPortionInput(event.target.value)} />
        </label>
        <fieldset className="space-y-3 rounded-2xl border border-[#D2DDD4] p-3 dark:border-[#3A4B3E]">
          <legend className="px-1 text-sm font-semibold">{t('Залишити на потім', 'Keep for later')}</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm">
              {t('Порцій залишити', 'Servings to keep')}
              <input className={`${fieldClass} mt-1`} type="number" inputMode="numeric" min="0" max={validServings ? servings : undefined} step="1"
                value={keepInput} aria-describedby="cooking-keep-hint" onChange={(event) => setKeepInput(event.target.value)} />
            </label>
            {keeping && <>
              <label className="block text-sm">
                {t('Де зберігати', 'Storage')}
                <select className={`${fieldClass} mt-1`} value={storage} onChange={(event) => setStorage(event.target.value as PreparedStorage)}>
                  {PREPARED_STORAGE.map((option) => <option key={option} value={option}>
                    {option === 'fridge' ? t('Холодильник', 'Fridge') : t('Морозильник', 'Freezer')}</option>)}
                </select>
              </label>
              <label className="block text-sm">
                {t('Вжити до (необовʼязково)', 'Use by (optional)')}
                <input className={`${fieldClass} mt-1`} type="date" min={pantryDay} value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
              </label>
            </>}
          </div>
          <p id="cooking-keep-hint" className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {!validKept ? t('Залишити можна від 0 до приготованої кількості порцій.', 'You can keep from 0 up to the servings you cooked.')
              : keeping && validServings ? t(`З'їдено зараз: ${servings - kept}, на потім: ${kept}. Інгредієнти списуються один раз — зараз, за всю приготовану кількість.`,
                `Eaten now: ${servings - kept}, kept: ${kept}. Ingredients are deducted once — now, for the whole batch.`)
                : t('Залишки зʼявляться в холодильнику як готова страва. Повторно інгредієнти не списуються.',
                  'Leftovers appear in your fridge as a prepared dish. Ingredients are never deducted twice.')}
          </p>
        </fieldset>
        <p role="status" className="rounded-2xl border border-[#D2DDD4] px-3 py-2.5 text-sm dark:border-[#3A4B3E]">
          {t(`Буде списано продуктів: ${summary.deducted}.`, `Products to deduct: ${summary.deducted}.`)}
          {summary.short > 0 && <span className="font-semibold text-[#8E4234] dark:text-[#F0A698]">
            {' '}{t(`Не вистачає: ${summary.short}.`, `Short: ${summary.short}.`)}
          </span>}
          {summary.missing > 0 && <>{' '}{t(`Немає придатних у запасах: ${summary.missing}.`, `Not available in the pantry: ${summary.missing}.`)}</>}
          {pantryLots && <>{' '}{t('Прострочені партії не використовуються; першими списуються партії з найближчим терміном.',
            'Expired lots are never used; lots expiring soonest are deducted first.')}</>}
        </p>
        <div className="divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/60 px-3 dark:divide-[#3A4B3E] dark:bg-[#202A22]">
          {rows.map((row, index) => {
            const { item, quantity, unit } = row;
            const { used, deducted, needsConfirmation, expired } = preview.lines[index];
            const units = row.originalUnit && !isPantryUnit(row.originalUnit) ? [row.originalUnit, ...pantryUnits] : pantryUnits;
            return (
              <div key={index} className="grid min-w-0 gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)]">
                <div className="min-w-0">
                  <p className="font-semibold">{item.name}</p>
                  <p className="mt-0.5 break-words text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                    {used && deducted > 0 ? t(`Із запасів −${formatIngredientAmount({ ...used, value: deducted }, language, 'measured')}`,
                      `From pantry −${formatIngredientAmount({ ...used, value: deducted }, language, 'measured')}`)
                      : expired ? t('Термін придатності минув. Списання немає.', 'Past its expiry date. Nothing will be deducted.')
                      : needsConfirmation ? t('Уточніть кількість або одиниці запасу. Списання немає.', 'Confirm the pantry quantity or unit. Nothing will be deducted.')
                        : used && row.pantryId && pantryItemIds.has(row.pantryId) ? t('Немає в запасах. Списання немає.', 'Not in your pantry. Nothing will be deducted.')
                          : t('Без списання', 'No deduction')}
                  </p>
                  {used && deducted > 0 && deducted < used.value && <p className="mt-0.5 text-xs font-semibold text-[#8E4234] dark:text-[#F0A698]">
                    {t(`Не вистачає ${formatIngredientAmount({ ...used, value: used.value - deducted }, language, 'measured')}`,
                      `Short by ${formatIngredientAmount({ ...used, value: used.value - deducted }, language, 'measured')}`)}
                  </p>}
                </div>
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  <input aria-label={t(`Використано · ${item.name}`, `Used · ${item.name}`)} className={fieldClass}
                    type="number" min="0" step="any" inputMode="decimal" value={quantity} placeholder={item.amount ? t('Уточніть кількість', 'Confirm quantity') : t('За смаком', 'To taste')}
                    onChange={(event) => setEdits((previous) => ({ ...previous, [index]: { quantity: event.target.value, unit } }))} />
                  <select aria-label={t(`Одиниця · ${item.name}`, `Unit · ${item.name}`)} value={unit} className={fieldClass}
                    onChange={(event) => {
                      const nextUnit = event.target.value as InventoryUnit;
                      const converted = convertInventoryQuantity(Number(quantity), unit, nextUnit);
                      setEdits((previous) => ({ ...previous, [index]: {
                        quantity: quantity === '0' ? '0' : converted === null ? '' : String(converted), unit: nextUnit,
                      } }));
                    }}>
                    {units.map((option) => <option key={option} value={option}>{isPantryUnit(option) ? PANTRY_UNITS[option][language]
                      : formatIngredientAmount({ value: 1, unit: option }, language).replace(/^1\s*/, '')}</option>)}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
        {invalidAmount && <p className="text-sm text-[#8E4234] dark:text-[#F0A698]" role="status">
          {t('Перевірте введені кількості інгредієнтів.', 'Check the ingredient quantities you entered.')}
        </p>}
        <div className="space-y-3">
          <p className="text-sm font-semibold">{t('Оцініть рецепт', 'Rate this recipe')}</p>
          <CookingRating rating={rating} onChange={setRating} />
          <label className="block text-sm font-semibold">
            {t('Особиста нотатка до приготування', 'Personal cooking note')}
            <textarea rows={3} className={`${fieldClass} mt-1`} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
        </div>
      </div>
      <div className="shrink-0 space-y-2 border-t border-[#E3EAE4] p-3 dark:border-[#2A372D] sm:px-7">
        {error && <p role="alert" className="text-sm">{t(...error)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onCancel}>{t('Назад', 'Back')}</Button>
          <Button type="submit" size="sm" disabled={pending || !validServings || invalidAmount || !validKept}>{t('Підтвердити приготування', 'Confirm cooking')}</Button>
        </div>
      </div>
    </form>
  );
}
