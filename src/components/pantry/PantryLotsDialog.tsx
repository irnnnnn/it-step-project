import { useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { formatPantryQuantity, PANTRY_UNITS, parsePantryQuantity, type PantryUnit } from '@/src/data/pantryStock';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { normalizeQuantity } from '@/src/lib/measurementUnits';
import { isPantryDate, isPantryExpired } from '@/src/lib/pantryDetails';
import { groupPantryLots, makePantryLot, projectLegacyPantryLots, type PantryLot } from '@/src/lib/pantryLots';

type Props = { product: string; label: string; onClose: () => void; restoreFocus: () => void };
type Draft = { lot?: PantryLot; quantity: string; unit: PantryUnit; acquiredOn: string; expiresOn: string; openedOn: string };
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-input bg-background px-2 text-base';

export function PantryLotsDialog({ product, label, onClose, restoreFocus }: Props) {
  const { language, t } = useSettings();
  const { pantryLots, pantryStock, pantryDetails, pantryDay, savePantryLot, removePantryLot } = useCart();
  const group = pantryLots ? groupPantryLots(pantryLots).get(product) ?? []
    : projectLegacyPantryLots(pantryStock, pantryDetails).filter((lot) => lot.ingredientId === product || (lot.ingredientId === null && lot.customProductId === product) || lot.id === product);
  const ingredientId = HOME_PANTRY_ITEMS.some(({ id }) => id === product) ? product : null;
  const [draft, setDraft] = useState<Draft>();
  const [removal, setRemoval] = useState<{ action: 'use' | 'remove'; lot: PantryLot }>();
  const [used, setUsed] = useState('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  function edit(lot?: PantryLot) {
    setRemoval(undefined);
    setFailed(false);
    setDraft({ lot, quantity: lot?.stock.quantity?.toString() ?? '', unit: lot?.stock.unit ?? pantryStock[product]?.unit ?? 'g',
      expiresOn: lot?.expiresOn ?? '', openedOn: lot?.openedOn ?? '', acquiredOn: lot ? lot.acquiredOn ?? '' : pantryDay });
  }

  async function commit(apply: () => Promise<boolean>) {
    setPending(true);
    setFailed(false);
    try {
      if (await apply()) {
        setDraft(undefined);
        setRemoval(undefined);
      } else setFailed(true);
    } catch { setFailed(true); }
    finally { setPending(false); }
  }

  function save() {
    if (!draft || pending) return;
    const quantity = parsePantryQuantity(draft.quantity, draft.unit);
    if ((draft.quantity.trim() && quantity === null) ||
      [draft.expiresOn, draft.openedOn, draft.acquiredOn].some((date) => date && !isPantryDate(date))) return;
    const now = new Date();
    const stock = quantity !== null ? { quantity, unit: draft.unit } : { quantity: null, unit: null } as const;
    const original = draft.lot;
    const lot = original ?? makePantryLot(newInventoryId(), ingredientId ? { ingredientId, name: null } : { ingredientId: null, name: label, customProductId: product }, stock, null, now);
    void commit(() => savePantryLot({ ...lot, stock, acquiredOn: draft.acquiredOn || null, expiresOn: draft.expiresOn || null,
      openedOn: draft.openedOn || null, updatedAt: now.toISOString() }, original));
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-w-lg overflow-y-auto p-4 sm:p-6" onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogTitle className="pr-12">{t(`Партії · ${label}`, `Lots · ${label}`)}</DialogTitle>
      <DialogDescription>{t('Кожна покупка має власну кількість і дати.', 'Each purchase has its own amount and dates.')}</DialogDescription>
      <ul className="mt-2 divide-y divide-border">
        {group.map((lot) => <li key={lot.id} className="py-2 text-sm">
          <p className="font-semibold">{lot.stock.quantity === null ? t('Кількість не вказано', 'Quantity not specified')
            : `${formatPantryQuantity(lot.stock.quantity, language)} ${PANTRY_UNITS[lot.stock.unit][language]}`}</p>
          <p className="break-words text-xs text-muted-foreground">
            {lot.expiresOn ? `${isPantryExpired(lot.expiresOn, pantryDay) ? t('Термін минув ·', 'Expired ·') : t('До', 'Expires')} ${lot.expiresOn}`
              : t('Термін невідомий', 'Expiry unknown')}
            {lot.acquiredOn && ` · ${t('Придбано', 'Acquired')} ${lot.acquiredOn}`}
            {lot.openedOn && ` · ${t('Відкрито', 'Opened')} ${lot.openedOn}`}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => edit(lot)}>{t('Редагувати', 'Edit')}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => {
              setFailed(false); setDraft(undefined); setUsed(''); setRemoval({ action: 'use', lot });
            }}>{t('Списати', 'Write off')}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => {
              setFailed(false); setDraft(undefined); setRemoval({ action: 'remove', lot });
            }}>{t('Видалити', 'Remove')}</Button>
          </div>
        </li>)}
      </ul>
      {!draft && !removal && <Button type="button" className="mt-2" onClick={() => edit()}>{t('Додати партію', 'Add a lot')}</Button>}
      {draft && <form className="space-y-2 rounded-xl border border-border p-3 text-sm" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <div className="grid grid-cols-2 gap-2">
          <label>{t('Кількість', 'Quantity')}<input inputMode="decimal" className={field} value={draft.quantity}
            onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} /></label>
          <label>{t('Одиниця', 'Unit')}<select className={field} value={draft.unit}
            onChange={(event) => setDraft({ ...draft, unit: event.target.value as PantryUnit })}>
            {Object.entries(PANTRY_UNITS).map(([unit, labels]) => <option key={unit} value={unit}>{labels[language]}</option>)}
          </select></label>
        </div>
        {(['acquiredOn', 'expiresOn', 'openedOn'] as const).map((key) => <label className="block" key={key}>
          {{ acquiredOn: t('Дата придбання', 'Acquired on'), expiresOn: t('Термін придатності', 'Expiry date'), openedOn: t('Відкрито', 'Opened on') }[key]}
          <input type="date" min="2000-01-01" max="2099-12-31" className={field} value={draft[key]}
            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
        </label>)}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || Boolean(draft.quantity.trim() && parsePantryQuantity(draft.quantity, draft.unit) === null)}>{t('Зберегти', 'Save')}</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setDraft(undefined)}>{t('Скасувати', 'Cancel')}</Button>
        </div>
      </form>}
      {removal && <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
        <p>{removal.action === 'remove' ? t('Видалити цю партію?', 'Remove this lot?') : t('Спишіть частину або весь залишок.', 'Write off part or all of the lot.')}</p>
        {removal.action === 'use' && removal.lot.stock.quantity !== null && <label className="block">
          {t(`Кількість · ${PANTRY_UNITS[removal.lot.stock.unit][language]}`, `Amount · ${PANTRY_UNITS[removal.lot.stock.unit][language]}`)}
          <input className={field} inputMode="decimal" value={used} onChange={(event) => setUsed(event.target.value)} />
        </label>}
        <div className="flex flex-wrap gap-2">
          {removal.action === 'use' && removal.lot.stock.quantity !== null && <Button type="button" variant="outline" disabled={pending || !used}
            onClick={() => {
              const { lot } = removal;
              const stock = lot.stock;
              if (stock.quantity === null) return;
              const amount = parsePantryQuantity(used, stock.unit);
              if (amount === null || amount >= stock.quantity) { setFailed(true); return; }
              void commit(() => savePantryLot({ ...lot, stock: { ...stock, quantity: normalizeQuantity(stock.quantity - amount) },
                updatedAt: new Date().toISOString() }, lot));
            }}>{t('Списати частину', 'Write off amount')}</Button>}
          <Button type="button" disabled={pending} onClick={() => {
            const { lot } = removal;
            void commit(() => removal.action === 'use' && lot.stock.quantity !== null
              ? savePantryLot({ ...lot, depleted: true, updatedAt: new Date().toISOString() }, lot) : removePantryLot(lot));
          }}>{removal.action === 'remove' ? t('Підтвердити видалення', 'Confirm removal') : t('Списати всю партію', 'Write off entire lot')}</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setRemoval(undefined)}>{t('Скасувати', 'Cancel')}</Button>
        </div>
      </div>}
      {failed && <p role="alert" className="mt-2 text-sm text-destructive">{t('Перевірте кількість, з’єднання й стан синхронізації запасів.', 'Check the amount, connection and pantry sync status.')}</p>}
    </DialogContent>
  </Dialog>;
}
