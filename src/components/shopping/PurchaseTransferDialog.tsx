import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { PANTRY_UNITS, type PantryUnit } from '@/src/data/pantryStock';
import { localizePantryItem } from '@/src/data/translations';
import { isPantryDate, pantryDate } from '@/src/lib/pantryDetails';
import { inventoryAmount, type PurchaseCandidate, type PurchaseTransfer } from '@/src/lib/inventoryTransactions';
import { actualPriceOf } from '@/src/lib/shoppingTrips';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useCriticalAction } from '@/src/components/account/criticalMessages';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const baseToPantry = { g: 'g', ml: 'ml', piece: 'pcs' } as const;
type Draft = { pantryId: string; quantity: string; unit: PantryUnit; expiresOn: string; skip: boolean };
export type FinishOutcome = { transferred: number; skipped: number };

/** Finish shopping: review purchased lines, choose which go to the pantry as new lots, and record the trip in history. */
export function PurchaseTransferDialog({ onClose, onSuccess }: { onClose: () => void; onSuccess: (outcome: FinishOutcome) => void }) {
  const { language, t } = useSettings();
  const { cloud } = useUserDataScope();
  const { purchasedItems, finishShopping, actualPrices } = useCart();
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [purchasedOn, setPurchasedOn] = useState(() => pantryDate());
  const [pending, setPending] = useState(false);
  // A double tap can submit twice before the disabled state renders: only the first submit runs.
  const submitting = useRef(false);
  const [stale, setStale] = useState<[string, string] | null>(null);
  const critical = useCriticalAction('purchase');
  const today = pantryDate();
  const options = useMemo(() => HOME_PANTRY_ITEMS.map((item) => localizePantryItem(item, language))
    .sort((a, b) => a.label.localeCompare(b.label, language)), [language]);
  const dateValid = !purchasedOn || (isPantryDate(purchasedOn) && purchasedOn <= today);
  const transfers: PurchaseTransfer[] = [];
  const skipped: Pick<PurchaseCandidate, 'source' | 'id' | 'token'>[] = [];
  let waiting = 0;
  const rows = purchasedItems.map((item) => {
    const key = `${item.source}:${item.id}:${item.token}`;
    const initial: Draft = { pantryId: item.pantryId ?? '', quantity: item.amount ? String(item.amount.value) : '',
      unit: item.amount ? baseToPantry[item.amount.unit] : 'pcs', expiresOn: '', skip: Boolean(item.incompatibleForm) };
    const draft = edits[key] ?? initial;
    const pantryId = item.pantryId ?? draft.pantryId;
    const amount = { value: Number(draft.quantity), unit: draft.unit };
    const ready = Boolean(!item.incompatibleForm && pantryId && draft.quantity.trim() && inventoryAmount(amount) &&
      (!item.amount || inventoryAmount(amount)?.unit === item.amount.unit) && (!draft.expiresOn || isPantryDate(draft.expiresOn)));
    if (draft.skip) skipped.push({ source: item.source, id: item.id, token: item.token });
    else if (ready) transfers.push({ source: item.source, id: item.id, token: item.token, pantryId, amount, expiresOn: draft.expiresOn || null });
    else waiting++;
    return { item, key, draft, ready, price: actualPriceOf(actualPrices, item) };
  });
  const finishing = transfers.length + skipped.length;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || pending || finishing === 0 || !dateValid) return;
    submitting.current = true;
    setPending(true);
    setStale(null);
    critical.begin();
    try {
      const outcome = await finishShopping({ purchasedOn: purchasedOn || null, transfers, skipped });
      if (outcome === 'saved') onSuccess({ transferred: transfers.length, skipped: skipped.length });
      else if (outcome === 'duplicate') setStale(['Ці покупки вже перенесено. Повторно їх не додано.', 'These purchases were already transferred. Nothing was added twice.']);
      else if (outcome === 'stale') setStale(['Список покупок змінився. Перевірте позиції та підтвердьте ще раз.', 'The shopping list changed. Review the items and confirm again.']);
      else setStale(critical.explain());
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const unitOptions = (item: PurchaseCandidate) => Object.entries(PANTRY_UNITS).filter(([unit]) => !item.amount ||
    inventoryAmount({ value: 1, unit: unit as PantryUnit })?.unit === item.amount.unit);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <form className="flex min-h-0 flex-col" onSubmit={(event) => { void submit(event); }}>
          <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-6">
            <div className="space-y-2 pr-12">
              <DialogTitle>{t('Перенести покупки в запаси', 'Transfer purchases to pantry')}</DialogTitle>
              <DialogDescription>{t('Завершення покупок: перевірте фактичну кількість і дати. Кожна покупка стане окремою партією, навіть якщо такий продукт уже є. Побутові товари й усе, що не треба зберігати, позначте «Не переносити».',
                'Finish shopping: check the actual amounts and dates. Each purchase becomes a separate lot, even if the product is already stored. Mark household goods and anything you will not store as “Do not transfer”.')}</DialogDescription>
            </div>
            {rows.length === 0 && <p role="status">{t('Немає покупок для перенесення.', 'There are no purchases to transfer.')}</p>}
            {rows.length > 0 && <label className="block text-xs text-muted-foreground">
              <span className="block pb-1 font-semibold text-foreground">{t('Дата покупки (необов’язково)', 'Purchase date (optional)')}</span>
              <input type="date" min="2000-01-01" max={today} className={field} value={purchasedOn}
                aria-label={t('Дата покупки', 'Purchase date')} aria-invalid={!dateValid}
                onChange={(event) => setPurchasedOn(event.target.value)} />
              {!dateValid && <span role="alert" className="block pt-1 font-medium text-[#8E4234] dark:text-[#F0A698]">
                {t('Дата покупки не може бути в майбутньому.', 'The purchase date cannot be in the future.')}
              </span>}
            </label>}
            <ul className="divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/60 px-3 dark:divide-[#3A4B3E] dark:bg-[#202A22]">
              {rows.map(({ item, key, draft, ready, price }) => {
                const name = language === 'uk' ? item.title : item.titleEn;
                const update = (next: Partial<Draft>) => setEdits((previous) => ({ ...previous, [key]: { ...draft, ...next } }));
                return (
                  <li key={key} className="space-y-2 py-3 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className={draft.skip ? 'font-semibold text-[#627267] dark:text-[#A9B8AC]' : 'font-semibold'}>{name}</p>
                      <p className="text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
                        {item.amount && `${t('Упаковка', 'Pack')} ${formatIngredientAmount(item.amount, language, 'measured')} · `}
                        {price ? `${t('Сплачено', 'Paid')} ${formatBudgetMoney(price.totalKopecks / 100, language)}` : t('Фактичну ціну не вказано', 'Actual price not entered')}
                      </p>
                    </div>
                    {item.incompatibleForm && <p className="text-xs text-[#8E4234] dark:text-[#F0A698]">
                      {t('Для готового продукту немає сумісної позиції в запасах. Його можна лише завершити без перенесення.',
                        'This prepared product has no matching pantry form. It can only be finished without a transfer.')}
                    </p>}
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                      <input type="checkbox" className="size-5 accent-[#568362]" checked={draft.skip} disabled={Boolean(item.incompatibleForm)}
                        aria-label={t(`Не переносити · ${name}`, `Do not transfer · ${name}`)}
                        onChange={(event) => update({ skip: event.target.checked })} />
                      {t('Не переносити в запаси', 'Do not add to pantry')}
                    </label>
                    {!draft.skip && !item.pantryId && <select value={draft.pantryId} onChange={(event) => update({ pantryId: event.target.value })}
                      aria-label={t(`Продукт у запасах · ${name}`, `Pantry ingredient · ${name}`)} className={field}>
                      <option value="">{t('Оберіть продукт', 'Choose an ingredient')}</option>
                      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>}
                    {!draft.skip && <div className="grid grid-cols-2 gap-2">
                      <input type="number" min="0" step="any" inputMode="decimal" value={draft.quantity} className={field}
                        onChange={(event) => update({ quantity: event.target.value })} placeholder={t('Кількість', 'Quantity')}
                        aria-label={t(`Придбано · ${name}`, `Purchased amount · ${name}`)} />
                      <select value={draft.unit} onChange={(event) => update({ unit: event.target.value as PantryUnit })} className={field}
                        aria-label={t(`Одиниця · ${name}`, `Unit · ${name}`)}>
                        {unitOptions(item).map(([unit, labels]) => <option key={unit} value={unit}>{labels[language]}</option>)}
                      </select>
                    </div>}
                    {!draft.skip && <label className="block text-xs text-muted-foreground">
                      <span className="block pb-1">{t('Термін придатності (необов’язково)', 'Expiry date (optional)')}</span>
                      <input type="date" min="2000-01-01" max="2099-12-31" className={field}
                        aria-label={t(`Термін придатності · ${name}`, `Expiry date · ${name}`)}
                        value={draft.expiresOn} onChange={(event) => update({ expiresOn: event.target.value })} />
                    </label>}
                    {!draft.skip && !ready && <p className="text-xs font-medium text-[#8E4234] dark:text-[#F0A698]">
                      {t('Перевірте продукт, кількість і дату перед перенесенням.', 'Check the ingredient, amount and date before transferring.')}
                    </p>}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="shrink-0 border-t border-[#E3EAE4] p-4 dark:border-[#2A372D] sm:px-6">
            {rows.length > 0 && <p className="mb-2 text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]" aria-live="polite">
              {t(`До запасів: ${transfers.length} · Без перенесення: ${skipped.length} · Залишиться у списку: ${waiting}`,
                `To pantry: ${transfers.length} · Not transferred: ${skipped.length} · Stays on the list: ${waiting}`)}
            </p>}
            {transfers.length > 0 && cloud && <p className="mb-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
              {t('Перенесення до запасів потребує з’єднання: його буде підтверджено лише після відповіді сервера.',
                'Transferring to the pantry needs a connection: it is confirmed only after the server answers.')}
            </p>}
            {stale && <p role="alert" className="mb-2 text-sm">{t(...stale)}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onClose}>{t('Скасувати', 'Cancel')}</Button>
              <Button type="submit" size="sm" disabled={pending || finishing === 0 || !dateValid}>
                {transfers.length || !skipped.length
                  ? t(`Підтвердити перенесення (${transfers.length})`, `Confirm transfer (${transfers.length})`)
                  : t(`Завершити без перенесення (${skipped.length})`, `Finish without transfer (${skipped.length})`)}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
