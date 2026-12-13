import { useMemo, useState, type FormEvent } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { PANTRY_UNITS, type PantryUnit } from '@/src/data/pantryStock';
import { localizePantryItem } from '@/src/data/translations';
import { isPantryDate } from '@/src/lib/pantryDetails';
import { inventoryAmount, type PurchaseTransfer } from '@/src/lib/inventoryTransactions';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useCriticalAction } from '@/src/components/account/criticalMessages';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';

export function PurchaseTransferDialog({ onClose, onSuccess }: { onClose: () => void; onSuccess: (count: number) => void }) {
  const { language, t } = useSettings();
  const { purchasedItems, transferPurchasedItems } = useCart();
  const [edits, setEdits] = useState<Record<string, { pantryId: string; quantity: string; unit: PantryUnit; expiresOn: string }>>({});
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState<[string, string] | null>(null);
  const critical = useCriticalAction('purchase');
  const options = useMemo(() => HOME_PANTRY_ITEMS.map((item) => localizePantryItem(item, language))
    .sort((a, b) => a.label.localeCompare(b.label, language)), [language]);
  const transfers: PurchaseTransfer[] = [];
  const rows = purchasedItems.map((item) => {
    const key = `${item.source}:${item.id}:${item.token}`;
    const draft = edits[key] ?? { pantryId: item.pantryId ?? '', quantity: '', unit: 'pcs' as const, expiresOn: '' };
    const pantryId = item.pantryId ?? draft.pantryId;
    const amount = item.amount ?? { value: Number(draft.quantity), unit: draft.unit };
    const ready = Boolean(!item.incompatibleForm && pantryId && inventoryAmount(amount) && (!draft.expiresOn || isPantryDate(draft.expiresOn)));
    if (ready) transfers.push({ source: item.source, id: item.id, token: item.token, pantryId, amount, expiresOn: draft.expiresOn || null });
    return { item, key, draft, ready };
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || transfers.length === 0) return;
    setPending(true);
    setStale(null);
    critical.begin();
    try {
      if (await transferPurchasedItems(transfers)) onSuccess(transfers.length);
      else setStale(critical.explain());
    } finally { setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <form className="flex min-h-0 flex-col" onSubmit={(event) => { void submit(event); }}>
          <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-6">
            <div className="space-y-2 pr-12">
              <DialogTitle>{t('Перенести покупки в запаси', 'Transfer purchases to pantry')}</DialogTitle>
            <DialogDescription>{t('У списку лише позначені покупки. Перевірте кількість, а для товарів без підтвердженого фасування введіть фактичний обсяг. Власний товар прив’яжіть до інгредієнта.',
                'Only checked purchases are listed. Check the amounts and enter the actual amount when the pack size is unconfirmed. Match custom items to a pantry ingredient.')}</DialogDescription>
            </div>
            {rows.length === 0 && <p role="status">{t('Немає покупок для перенесення.', 'There are no purchases to transfer.')}</p>}
            <ul className="divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/60 px-3 dark:divide-[#3A4B3E] dark:bg-[#202A22]">
              {rows.map(({ item, key, draft, ready }) => {
                const name = language === 'uk' ? item.title : item.titleEn;
                const update = (next: Partial<typeof draft>) => setEdits((previous) => ({ ...previous, [key]: { ...draft, ...next } }));
                return (
                  <li key={key} className="space-y-2 py-3 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-semibold">{name}</p>
                      {item.amount && <p className="font-medium tabular-nums">{formatIngredientAmount(item.amount, language, 'measured')}</p>}
                    </div>
                    {item.incompatibleForm && <p className="text-xs text-[#8E4234] dark:text-[#F0A698]">
                      {t('Готовий продукт залишиться в покупках. Для нього немає сумісної позиції в запасах.',
                        'This prepared product will stay on the shopping list. There is no matching form in the pantry.')}
                    </p>}
                    {!item.incompatibleForm && !item.pantryId && <select value={draft.pantryId} onChange={(event) => update({ pantryId: event.target.value })}
                      aria-label={t(`Продукт у запасах · ${name}`, `Pantry ingredient · ${name}`)} className={field}>
                      <option value="">{t('Оберіть продукт', 'Choose an ingredient')}</option>
                      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>}
                    {!item.incompatibleForm && !item.amount && <div className="grid grid-cols-2 gap-2">
                      <input type="number" min="0" step="any" inputMode="decimal" value={draft.quantity} className={field}
                        onChange={(event) => update({ quantity: event.target.value })} placeholder={t('Кількість', 'Quantity')}
                        aria-label={t(`Придбано · ${name}`, `Purchased amount · ${name}`)} />
                      <select value={draft.unit} onChange={(event) => update({ unit: event.target.value as PantryUnit })} className={field}
                        aria-label={t(`Одиниця · ${name}`, `Unit · ${name}`)}>
                        {Object.entries(PANTRY_UNITS).map(([unit, labels]) => <option key={unit} value={unit}>{labels[language]}</option>)}
                      </select>
                    </div>}
                    {!item.incompatibleForm && <label className="block text-xs text-muted-foreground">
                      <span className="block pb-1">{t('Термін придатності (необов’язково)', 'Expiry date (optional)')}</span>
                      <input type="date" min="2000-01-01" max="2099-12-31" className={field}
                        aria-label={t(`Термін придатності · ${name}`, `Expiry date · ${name}`)}
                        value={draft.expiresOn} onChange={(event) => update({ expiresOn: event.target.value })} />
                    </label>}
                    {!item.incompatibleForm && !ready && <p className="text-xs font-medium text-[#8E4234] dark:text-[#F0A698]">
                      {t('Перевірте продукт, кількість і дату перед перенесенням.', 'Check the ingredient, amount and date before transferring.')}
                    </p>}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="shrink-0 border-t border-[#E3EAE4] p-4 dark:border-[#2A372D] sm:px-6">
            {stale && <p role="alert" className="mb-2 text-sm">{t(...stale)}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onClose}>{t('Скасувати', 'Cancel')}</Button>
              <Button type="submit" size="sm" disabled={pending || transfers.length === 0}>
                {t(`Підтвердити перенесення (${transfers.length})`, `Confirm transfer (${transfers.length})`)}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
