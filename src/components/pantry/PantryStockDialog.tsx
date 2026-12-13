import { useId, useRef, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import {
  formatPantryQuantity,
  isPantryQuantity,
  isPantryUnit,
  PANTRY_UNITS,
  parsePantryQuantity,
  UNKNOWN_PANTRY_STOCK,
  type PantryStock,
  type PantryUnit,
} from '@/src/data/pantryStock';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

interface PantryStockDialogProps {
  label: string;
  stock: PantryStock;
  onChange: (stock: PantryStock) => Promise<void>;
  onRemove: () => void;
  onClose: () => void;
  onAddLot: () => void;
  restoreFocus: () => void;
}

export function PantryStockDialog({
  label,
  stock,
  onChange,
  onRemove,
  onClose,
  onAddLot,
  restoreFocus,
}: PantryStockDialogProps) {
  const { language, t } = useSettings();
  const quantityId = useId();
  const unitId = useId();
  const messageId = useId();
  const quantityInput = useRef<HTMLInputElement>(null);
  const pendingSave = useRef(Promise.resolve());
  const [draft, setDraft] = useState(() =>
    stock.quantity === null ? '' : formatPantryQuantity(stock.quantity, language)
  );
  const [unit, setUnit] = useState<PantryUnit>(stock.unit ?? 'g');
  const invalid = draft.trim() !== '' && parsePantryQuantity(draft, unit) === null;
  const step = PANTRY_UNITS[unit].step;
  const quantity = parsePantryQuantity(draft, unit) ?? 0;

  function save(stock: PantryStock) {
    pendingSave.current = onChange(stock);
  }

  async function closeAfterSave(next = onClose) {
    await pendingSave.current;
    next();
  }

  function updateQuantity(input: string) {
    setDraft(input);
    if (input.trim() === '') {
      save(UNKNOWN_PANTRY_STOCK);
      return;
    }

    const value = parsePantryQuantity(input, unit);
    if (value !== null) save({ quantity: value, unit });
  }

  function adjustQuantity(delta: number) {
    const value = Number((quantity + delta).toPrecision(15));
    if (!isPantryQuantity(value, unit)) return;
    setDraft(formatPantryQuantity(value, language));
    save({ quantity: value, unit });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) void closeAfterSave(); }}>
      <DialogContent
        className="max-w-md overflow-y-auto p-5 sm:p-7"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          quantityInput.current?.focus();
          quantityInput.current?.select();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogTitle className="pr-12">{label}</DialogTitle>
        <DialogDescription className="mt-2">
          {t('Це кількість наявної партії. Зміни зберігаються автоматично.', 'This is the amount of the existing lot. Changes save automatically.')}
        </DialogDescription>

        <form className="mt-5 space-y-5" onSubmit={(event) => {
          event.preventDefault();
          if (!invalid) void closeAfterSave();
        }}>
          <div className="flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <label htmlFor={quantityId} className="mb-1.5 block text-sm font-medium">
                {t('Кількість', 'Quantity')}
              </label>
              <div className="flex rounded-xl border border-[#D2DDD4] dark:border-[#3A4B3E]">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="w-11 rounded-r-none"
                  aria-label={t('Зменшити кількість', 'Decrease quantity')}
                  disabled={quantity <= step}
                  onClick={() => adjustQuantity(-step)}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </Button>
                <input
                  id={quantityId}
                  ref={quantityInput}
                  inputMode="decimal"
                  type="text"
                  value={draft}
                  onChange={(event) => updateQuantity(event.target.value)}
                  aria-invalid={invalid}
                  aria-describedby={invalid || stock.quantity === null ? messageId : undefined}
                  placeholder="—"
                  className="min-w-0 flex-1 border-x border-[#E3EAE4] dark:border-[#3A4B3E] bg-transparent px-1 text-center text-base tabular-nums sm:text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#568362]"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="w-11 rounded-l-none"
                  aria-label={t('Збільшити кількість', 'Increase quantity')}
                  onClick={() => adjustQuantity(step)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div>
              <label htmlFor={unitId} className="mb-1.5 block text-sm font-medium">
                {t('Одиниця', 'Unit')}
              </label>
              <select
                id={unitId}
                value={unit}
                onChange={(event) => {
                  const next = event.target.value;
                  if (!isPantryUnit(next)) return;
                  setUnit(next);
                  if (quantity > 0) save({ quantity, unit: next });
                }}
                className="h-[46px] rounded-xl border border-[#D2DDD4] dark:border-[#3A4B3E] bg-[#FDFCFA] dark:bg-[#181F1A] px-3 text-sm focus-visible:outline-2 focus-visible:outline-[#568362]"
              >
                {Object.entries(PANTRY_UNITS).map(([value, labels]) => (
                  <option key={value} value={value}>{labels[language]}</option>
                ))}
              </select>
            </div>
          </div>

          {(invalid || stock.quantity === null) && (
            <p id={messageId} className="text-sm text-[#5C695F] dark:text-[#A9B8AC]" role="status">
              {invalid
                ? t('Введіть число більше за нуль.', 'Enter a number greater than zero.')
                : t('Кількість не вказано', 'Quantity not specified')}
            </p>
          )}

          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onRemove}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('Видалити із запасів', 'Remove from pantry')}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void closeAfterSave(onAddLot)}>
              <Plus className="size-4" aria-hidden="true" />{t('Додати партію', 'Add lot')}
            </Button>
            <Button type="submit" size="sm" disabled={invalid}>{t('Готово', 'Done')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
