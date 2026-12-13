import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { formatPantryQuantity, PANTRY_UNITS, parsePantryQuantity, type PantryUnit } from '@/src/data/pantryStock';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { normalizeQuantity } from '@/src/lib/measurementUnits';
import { isPantryDate, isPantryExpired } from '@/src/lib/pantryDetails';
import { makePantryLot, type PantryLot } from '@/src/lib/pantryLots';
import { UserDataError, type UserDataFailure } from '@/src/lib/firebase/userDataError';
import { syncErrorMessage } from '@/src/components/account/syncMessages';

type Product = { product: string; label: string; startAdding?: boolean };
type Draft = { lot?: PantryLot; quantity: string; unit: PantryUnit; acquiredOn: string; expiresOn: string; openedOn: string };
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-input bg-background px-2 text-base';

export function PantryLotsDialog({ onClose, restoreFocus, ...product }: Product & { onClose: () => void; restoreFocus: () => void }) {
  const [pending, setPending] = useState(false);
  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-w-lg overflow-y-auto p-4 sm:p-6" onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <PantryLotsContent {...product} pending={pending} setPending={setPending} />
    </DialogContent>
  </Dialog>;
}

export function PantryLotsContent({ product, label, startAdding, pending, setPending, onReturn }: Product & {
  pending: boolean; setPending: (pending: boolean) => void; onReturn?: (saved: boolean) => void;
}) {
  const { language, t } = useSettings();
  const { pantryLotGroups, pantryStock, pantryDay, savePantryLot, removePantryLot } = useCart();
  const group = pantryLotGroups.get(product) ?? [];
  const ingredientId = HOME_PANTRY_ITEMS.some(({ id }) => id === product) ? product : null;
  const heading = useRef<HTMLHeadingElement>(null);
  const editor = useRef<HTMLFormElement>(null);
  const unitId = useId();
  const saving = useRef(false);
  const lastAttempt = useRef<() => Promise<boolean>>(undefined);
  const newDraft = (lot?: PantryLot): Draft => ({
    lot, quantity: lot?.stock.quantity == null ? '' : formatPantryQuantity(lot.stock.quantity, language),
    unit: lot?.stock.unit ?? pantryStock[product]?.unit ?? 'g', expiresOn: lot?.expiresOn ?? '',
    openedOn: lot?.openedOn ?? '', acquiredOn: lot ? lot.acquiredOn ?? '' : pantryDay,
  });
  const [draft, setDraft] = useState<Draft | undefined>(() => onReturn || startAdding ? newDraft() : undefined);
  const [removal, setRemoval] = useState<{ action: 'use' | 'remove'; lot: PantryLot }>();
  const [used, setUsed] = useState('');
  const [failure, setFailure] = useState<UserDataFailure>();
  const editedLot = draft?.lot ?? removal?.lot;
  const currentLot = group.find(({ id }) => id === editedLot?.id);

  const editing = Boolean(draft);
  useEffect(() => {
    if (onReturn) heading.current?.focus();
  }, [onReturn]);
  useEffect(() => {
    if (editing && !onReturn) editor.current?.focus();
  }, [editing, onReturn]);

  function edit(lot?: PantryLot) {
    setRemoval(undefined);
    setFailure(undefined);
    setDraft(newDraft(lot));
  }

  async function commit(apply: () => Promise<boolean>) {
    if (saving.current) return;
    saving.current = true;
    lastAttempt.current = apply;
    setPending(true);
    setFailure(undefined);
    try {
      if (await apply()) {
        setDraft(undefined);
        setRemoval(undefined);
        onReturn?.(true);
      } else setFailure('unknown');
    } catch (error) {
      const code = error instanceof UserDataError ? error.code : 'unknown';
      console.warn('[pantry-save]', { code, action: removal?.action ?? (draft?.lot ? 'edit' : 'add') });
      setFailure(code);
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  function save() {
    if (!draft || pending) return;
    const quantity = parsePantryQuantity(draft.quantity, draft.unit);
    if ((draft.quantity.trim() && quantity === null) ||
      [draft.expiresOn, draft.openedOn, draft.acquiredOn].some((date) => date && !isPantryDate(date))) {
      setFailure('invalid-data');
      return;
    }
    const now = new Date();
    const stock = quantity !== null ? { quantity, unit: draft.unit } : { quantity: null, unit: null } as const;
    const original = draft.lot;
    const lot = original ?? makePantryLot(newInventoryId(), ingredientId ? { ingredientId, name: null } : { ingredientId: null, name: label, customProductId: product }, stock, null, now);
    void commit(() => savePantryLot({ ...lot, stock, acquiredOn: draft.acquiredOn || null, expiresOn: draft.expiresOn || null,
      openedOn: draft.openedOn || null, updatedAt: now.toISOString() }, original));
  }

  return <>
      <DialogTitle ref={heading} tabIndex={-1} className="pr-12">
        {onReturn ? t(`Додати партію · ${label}`, `Add lot · ${label}`) : t(`Партії · ${label}`, `Lots · ${label}`)}
      </DialogTitle>
      <DialogDescription>{onReturn
        ? t('Нова партія збережеться окремо з власною кількістю та датами.', 'The new lot will have its own amount and dates.')
        : t('Кожна партія має власну кількість і дати.', 'Each lot has its own amount and dates.')}</DialogDescription>
      {!onReturn && <>
      {!draft && !removal && <div className="mt-3">
        <Button type="button" onClick={() => edit()}>{t('Додати партію', 'Add lot')}</Button>
      </div>}
      <ul className="mt-2 divide-y divide-border">
        {group.map((lot) => <li key={lot.id} className="py-2 text-sm">
          <p className="font-semibold">{lot.stock.quantity === null ? t('Кількість не вказано', 'Quantity not specified')
            : `${formatPantryQuantity(lot.stock.quantity, language)} ${PANTRY_UNITS[lot.stock.unit][language]}`}</p>
          {lot.expiresOn && !isPantryExpired(lot.expiresOn, pantryDay) && <p className="text-xs text-muted-foreground">
            {t('Термін чинний', 'Within expiry date')}
          </p>}
          <p className="break-words text-xs text-muted-foreground">
            {lot.expiresOn ? `${isPantryExpired(lot.expiresOn, pantryDay) ? t('Термін минув ·', 'Expired ·') : t('До', 'Expires')} ${lot.expiresOn}`
              : t('Термін невідомий', 'Expiry unknown')}
            {lot.acquiredOn && ` · ${t('Придбано', 'Acquired')} ${lot.acquiredOn}`}
            {lot.openedOn && ` · ${t('Відкрито', 'Opened')} ${lot.openedOn}`}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => edit(lot)}>{t('Редагувати', 'Edit')}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => {
              setFailure(undefined); setDraft(undefined); setUsed(''); setRemoval({ action: 'use', lot });
            }}>{t('Списати', 'Write off')}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => {
              setFailure(undefined); setDraft(undefined); setRemoval({ action: 'remove', lot });
            }}>{t('Видалити', 'Remove')}</Button>
          </div>
        </li>)}
      </ul>
      </>}
      {draft && <form ref={editor} tabIndex={-1} className="mt-3 space-y-2 rounded-xl border border-border p-3 text-sm"
        aria-label={draft.lot ? t('Редагувати наявну партію', 'Edit existing lot') : t('Нова партія', 'New lot')}
        onSubmit={(event) => { event.preventDefault(); save(); }}>
        {!onReturn && <h3 className="font-semibold">{draft.lot ? t('Редагувати наявну партію', 'Edit existing lot') : t('Нова партія', 'New lot')}</h3>}
        <div className="grid grid-cols-2 gap-2">
          <label>{t('Кількість', 'Quantity')}<input inputMode="decimal" readOnly={pending} className={field} value={draft.quantity}
            onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} /></label>
          <div>
            <label htmlFor={unitId}>{t('Одиниця', 'Unit')}</label>
            <select id={unitId} className={field} disabled={pending} value={draft.unit}
            onChange={(event) => setDraft({ ...draft, unit: event.target.value as PantryUnit })}>
            {Object.entries(PANTRY_UNITS).map(([unit, labels]) => <option key={unit} value={unit}>{labels[language]}</option>)}
            </select>
          </div>
        </div>
        {(['acquiredOn', 'expiresOn', 'openedOn'] as const).map((key) => <label className="block" key={key}>
          {{ acquiredOn: t('Дата придбання', 'Acquired on'), expiresOn: t('Термін придатності', 'Expiry date'), openedOn: t('Відкрито', 'Opened on') }[key]}
          <input type="date" readOnly={pending} min="2000-01-01" max="2099-12-31" className={field} value={draft[key]}
            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
        </label>)}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || Boolean(draft.quantity.trim() && parsePantryQuantity(draft.quantity, draft.unit) === null)}>{t('Зберегти', 'Save')}</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => { setFailure(undefined); if (onReturn) onReturn(false); else setDraft(undefined); }}>
            {onReturn ? t('До каталогу', 'Back to catalog') : t('Скасувати', 'Cancel')}
          </Button>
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
              if (amount === null || amount >= stock.quantity) { setFailure('invalid-data'); return; }
              void commit(() => savePantryLot({ ...lot, stock: { ...stock, quantity: normalizeQuantity(stock.quantity - amount) },
                updatedAt: new Date().toISOString() }, lot));
            }}>{t('Списати частину', 'Write off amount')}</Button>}
          <Button type="button" disabled={pending} onClick={() => {
            const { lot } = removal;
            void commit(() => removal.action === 'use' && lot.stock.quantity !== null
              ? savePantryLot({ ...lot, depleted: true, updatedAt: new Date().toISOString() }, lot) : removePantryLot(lot));
          }}>{removal.action === 'remove' ? t('Підтвердити видалення', 'Confirm removal') : t('Списати всю партію', 'Write off entire lot')}</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => { setFailure(undefined); setRemoval(undefined); }}>{t('Скасувати', 'Cancel')}</Button>
        </div>
      </div>}
      {failure && <div className="mt-2 space-y-2">
        <p role="alert" className="text-sm text-destructive">{t('Партію не збережено.', 'The lot was not saved.')}{' '}
          {failure === 'invalid-data'
            ? t('Перевірте введену кількість і дати.', 'Check the amount and dates you entered.')
            : t(...syncErrorMessage({ code: failure }))}</p>
        {failure === 'conflict' && currentLot && <Button type="button" variant="outline" disabled={pending} onClick={() => edit(currentLot)}>
          {t('Відкрити актуальну партію', 'Open the current lot')}
        </Button>}
        {failure !== 'conflict' && failure !== 'invalid-data' && <Button type="button" variant="outline" disabled={pending}
          onClick={() => { if (draft) save(); else if (lastAttempt.current) void commit(lastAttempt.current); }}>
          {t('Повторити', 'Retry')}
        </Button>}
      </div>}
  </>;
}
