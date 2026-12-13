import { useState } from 'react';
import { useSettings } from '@/src/context/SettingsContext';
import { PANTRY_UNITS, isPantryUnit, parsePantryQuantity, type PantryUnit } from '@/src/data/pantryStock';
import { EMPTY_DATES, isPantryDate, type PantryProductDetails } from '@/src/lib/pantryDetails';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

interface Props {
  label?: string;
  ingredientId?: string;
  details?: PantryProductDetails;
  onSave: (data: PantryProductDetails) => Promise<void>;
  onClose: () => void;
  onOpenLots?: () => void;
  restoreFocus: () => void;
}

const input = 'block min-h-11 w-full rounded-xl border border-input bg-background px-3 text-base';
export function PantryDetailsDialog({ label, ingredientId, details, onSave, onClose, onOpenLots, restoreFocus }: Props) {
  const { language, t } = useSettings();
  const [dates, setDates] = useState(() => details ?? EMPTY_DATES);
  const [name, setName] = useState(details?.name ?? '');
  const [unit, setUnit] = useState<PantryUnit>(details?.stock.unit ?? 'g');
  const [quantity, setQuantity] = useState(details?.stock.quantity?.toString() ?? '');
  const [saving, setSaving] = useState(false);
  const amount = parsePantryQuantity(quantity, unit);
  const invalid = (!ingredientId && (!name.trim() || (quantity.trim() && amount === null))) ||
    [dates.expiresOn, dates.openedOn].some((date) => date !== null && !isPantryDate(date));

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-md overflow-y-auto p-5 sm:p-7" onCloseAutoFocus={(event) => {
      event.preventDefault();
      restoreFocus();
    }}>
      <DialogTitle>{label ?? t('Власний продукт', 'Custom pantry item')}</DialogTitle>
      <DialogDescription>{ingredientId ? t('Зазнач дати на упаковці, якщо вони відомі.', 'Enter package dates if you know them.')
        : t('Збережи продукт зі своєю назвою.', 'Save an item using your own name.')}</DialogDescription>
      <form className="mt-4 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (invalid || saving) return;
        setSaving(true);
        void onSave({ ingredientId: ingredientId ?? null, name: ingredientId ? null : name.trim(),
          openedOn: dates.openedOn, expiresOn: dates.expiresOn,
          stock: !ingredientId && amount !== null ? { quantity: amount, unit } : { quantity: null, unit: null },
        }).then(onClose).finally(() => setSaving(false));
      }}>
        {!ingredientId && <>
          <label className="block space-y-1 text-sm">{t('Назва продукту', 'Item name')}
            <input className={input} value={name} onChange={(event) => setName(event.target.value)} maxLength={160} required />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-sm">{t('Кількість', 'Quantity')}
              <input className={input} value={quantity} onChange={(event) => setQuantity(event.target.value)} inputMode="decimal" />
            </label>
            <label className="space-y-1 text-sm">{t('Одиниця', 'Unit')}
              <select className={input} value={unit} onChange={(event) => {
                if (isPantryUnit(event.target.value)) setUnit(event.target.value);
              }}>{Object.entries(PANTRY_UNITS).map(([value, labels]) => <option key={value} value={value}>{labels[language]}</option>)}</select>
            </label>
          </div>
        </>}
        <label className="block space-y-1 text-sm">{t('Термін придатності', 'Expiry date')}
          <input className={input} type="date" value={dates.expiresOn ?? ''} min="2000-01-01" max="2099-12-31"
            onChange={(event) => setDates({ ...dates, expiresOn: event.target.value || null })} />
        </label>
        <label className="block space-y-1 text-sm">{t('Відкрито', 'Opened on')}
          <input className={input} type="date" value={dates.openedOn ?? ''} min="2000-01-01" max="2099-12-31"
            onChange={(event) => setDates({ ...dates, openedOn: event.target.value || null })} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={Boolean(invalid) || saving}>{t('Зберегти', 'Save')}</Button>
          {onOpenLots && <Button type="button" variant="outline" disabled={saving} onClick={onOpenLots}>{t('Відкрити партії', 'Open lots')}</Button>}
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
