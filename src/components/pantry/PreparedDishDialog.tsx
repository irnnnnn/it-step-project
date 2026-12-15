import { useState } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { isPantryDate } from '@/src/lib/pantryDetails';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { MAX_SERVINGS } from '@/src/lib/domainValidation';
import {
  PREPARED_NAME_LIMIT, PREPARED_STORAGE, preparedStatus, remainingServings, type PreparedDish, type PreparedStorage, type PreparedUseKind,
} from '@/src/lib/preparedDishes';
import { PreparedStorageNote } from './PreparedStorageNote';

const input = 'block min-h-11 w-full rounded-xl border border-input bg-background px-3 text-base';

export type PreparedDishDialogMode = { kind: 'add' } | { kind: 'edit'; dish: PreparedDish } | { kind: 'use'; dish: PreparedDish };

/** Adds a hand-entered dish, edits one, or records eaten / written-off portions. */
export function PreparedDishDialog({ mode, title, onClose, restoreFocus, onUsed }: {
  mode: PreparedDishDialogMode;
  /** The dish's display title (catalog recipe or the user's name). */
  title: string;
  onClose: () => void;
  restoreFocus: () => void;
  onUsed?: (useId: string, kind: PreparedUseKind, servings: number) => void;
}) {
  const { t } = useSettings();
  const { pantryDay, preparedUses, addPreparedDish, editPreparedDish, consumePreparedDish, undoPreparedUse, removePreparedDish } = useCart();
  const dish = mode.kind === 'add' ? null : mode.dish;
  const left = dish ? remainingServings(dish, preparedUses) : 0;
  const expired = dish ? preparedStatus(dish, pantryDay) === 'expired' : false;
  const [name, setName] = useState(dish?.name ?? '');
  const [servings, setServings] = useState(String(mode.kind === 'add' ? 2 : mode.kind === 'edit' || expired ? left : Math.min(1, left)));
  const [cookedOn, setCookedOn] = useState(dish?.cookedOn ?? pantryDay);
  const [expiresOn, setExpiresOn] = useState(dish?.expiresOn ?? '');
  const [storage, setStorage] = useState<PreparedStorage>(dish?.storage ?? 'fridge');
  const [kind, setKind] = useState<PreparedUseKind>(expired ? 'discarded' : 'eaten');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // One id per dialog, so a repeated submit cannot record the same action twice.
  const [requestId] = useState(newInventoryId);
  const count = Number(servings);
  const min = mode.kind === 'edit' ? 0 : 1;
  const max = mode.kind === 'use' ? left : MAX_SERVINGS;
  const validCount = Number.isInteger(count) && count >= min && count <= max;
  const validDates = isPantryDate(cookedOn) && cookedOn <= pantryDay && (!expiresOn || (isPantryDate(expiresOn) && expiresOn >= cookedOn));
  const needsName = mode.kind === 'add' || (mode.kind === 'edit' && !dish?.recipeId);
  const invalid = !validCount || (mode.kind !== 'use' && (!validDates || (needsName && !name.trim())));
  const history = dish ? preparedUses.filter((use) => use.dishId === dish.id).slice(-5).reverse() : [];

  async function submit() {
    if (invalid || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      let ok: boolean;
      if (mode.kind === 'add') {
        ok = Boolean(await addPreparedDish({ id: requestId, recipeId: null, name: name.trim(), servings: count, cookedOn,
          expiresOn: expiresOn || null, storage }));
      } else if (mode.kind === 'edit') {
        ok = await editPreparedDish(mode.dish.id, { ...(needsName && { name: name.trim() }), cookedOn, expiresOn: expiresOn || null, storage, left: count });
      } else {
        ok = await consumePreparedDish({ id: requestId, dishId: mode.dish.id, servings: count, kind });
        if (ok) onUsed?.(requestId, kind, count);
      }
      if (ok) onClose();
      else setFailed(true);
    } finally { setSaving(false); }
  }

  const heading = mode.kind === 'add' ? t('Додати готову страву', 'Add a prepared dish')
    : mode.kind === 'edit' ? t('Редагувати готову страву', 'Edit prepared dish') : t('Використати або списати', 'Use or write off');

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-md overflow-y-auto p-5 sm:p-7" onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogTitle className="pr-12">{heading}</DialogTitle>
      <DialogDescription>
        {mode.kind === 'add' ? t('Наприклад, страва без рецепта в каталозі. Інгредієнти не списуються.', 'For example, a dish that is not in the catalog. No ingredients are deducted.')
          : <>{title} · {t(`Залишилось порцій: ${left}`, `Servings left: ${left}`)}</>}
      </DialogDescription>
      <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {needsName && <label className="block space-y-1 text-sm">{t('Назва страви', 'Dish name')}
          <input className={input} value={name} maxLength={PREPARED_NAME_LIMIT} required onChange={(event) => setName(event.target.value)} />
        </label>}
        {mode.kind === 'use' ? <>
          <fieldset className="space-y-2">
            <legend className="text-sm">{t('Що сталося з порціями?', 'What happened to the servings?')}</legend>
            <div className="flex flex-wrap gap-2">
              {(['eaten', 'discarded'] as const).map((option) => <label key={option}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm ${kind === option ? 'border-[#568362] bg-[#EDF4EE] dark:bg-[#202A22]' : 'border-input'} ${option === 'eaten' && expired ? 'opacity-50' : ''}`}>
                <input type="radio" name="prepared-use-kind" value={option} checked={kind === option} disabled={option === 'eaten' && expired}
                  onChange={() => setKind(option)} />
                {option === 'eaten' ? t('Зʼїли', 'Eaten') : t('Списати', 'Write off')}
              </label>)}
            </div>
            {expired && <p className="text-xs text-[#8E4234] dark:text-[#F0A698]">
              {t('Дата, яку ви вказали, минула. Таку страву можна лише списати.', 'The date you entered has passed. This dish can only be written off.')}
            </p>}
          </fieldset>
          <label className="block space-y-1 text-sm">{t('Порцій', 'Servings')}
            <input className={input} type="number" inputMode="numeric" min={1} max={left} step={1} value={servings} onChange={(event) => setServings(event.target.value)} />
          </label>
          {left > 1 && <Button type="button" variant="ghost" size="sm" className="px-2" onClick={() => setServings(String(left))}>
            {t(`Усі ${left}`, `All ${left}`)}
          </Button>}
        </> : <>
          <label className="block space-y-1 text-sm">{mode.kind === 'add' ? t('Порцій', 'Servings') : t('Залишилось порцій', 'Servings left')}
            <input className={input} type="number" inputMode="numeric" min={min} max={max} step={1} value={servings} onChange={(event) => setServings(event.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-sm">{t('Приготовано', 'Cooked on')}
              <input className={input} type="date" value={cookedOn} max={pantryDay} required onChange={(event) => setCookedOn(event.target.value)} />
            </label>
            <label className="space-y-1 text-sm">{t('Вжити до (необовʼязково)', 'Use by (optional)')}
              <input className={input} type="date" value={expiresOn} min={cookedOn} onChange={(event) => setExpiresOn(event.target.value)} />
            </label>
          </div>
          <label className="block space-y-1 text-sm">{t('Де зберігається', 'Storage')}
            <select className={input} value={storage} onChange={(event) => setStorage(event.target.value as PreparedStorage)}>
              {PREPARED_STORAGE.map((option) => <option key={option} value={option}>{option === 'fridge' ? t('Холодильник', 'Fridge') : t('Морозильник', 'Freezer')}</option>)}
            </select>
          </label>
          <PreparedStorageNote storage={storage} />
        </>}
        {!validCount && <p role="status" className="text-sm text-[#8E4234] dark:text-[#F0A698]">
          {t(`Вкажіть ціле число від ${min} до ${max}.`, `Enter a whole number from ${min} to ${max}.`)}
        </p>}
        {mode.kind !== 'use' && !validDates && <p role="status" className="text-sm text-[#8E4234] dark:text-[#F0A698]">
          {t('Дата приготування не може бути в майбутньому, а «вжити до» — раніше за неї.', 'The cooking date cannot be in the future, and the use-by date cannot be before it.')}
        </p>}
        {failed && <p role="alert" className="text-sm text-[#8E4234] dark:text-[#F0A698]">
          {t('Не вдалося зберегти. Можливо, кількість порцій змінилася на іншому пристрої — перевірте й спробуйте ще раз.',
            'Could not save. The servings may have changed on another device — check and try again.')}
        </p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={invalid || saving}>{mode.kind === 'use' ? t('Підтвердити', 'Confirm') : t('Зберегти', 'Save')}</Button>
          {mode.kind === 'edit' && history.every((use) => use.reversed) && <Button type="button" variant="ghost" disabled={saving} onClick={() => {
            setSaving(true);
            void removePreparedDish(mode.dish.id).then((ok) => { if (ok) onClose(); else setFailed(true); }).finally(() => setSaving(false));
          }}>{t('Видалити запис', 'Delete entry')}</Button>}
        </div>
      </form>
      {mode.kind === 'edit' && history.length > 0 && <section className="mt-5 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">{t('Останні дії', 'Recent actions')}</h3>
        <ul className="mt-2 space-y-1.5 text-sm">
          {history.map((use) => <li key={use.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className={use.reversed ? 'text-muted-foreground line-through' : ''}>
              {use.kind === 'eaten' ? t('Зʼїли', 'Eaten') : t('Списано', 'Written off')} · {use.servings} · <time dateTime={use.at}>{use.at.slice(0, 10)}</time>
            </span>
            {!use.reversed && <Button type="button" variant="ghost" size="sm" className="px-2" disabled={saving}
              onClick={() => { void undoPreparedUse(use.id); }}>{t('Скасувати', 'Undo')}</Button>}
          </li>)}
        </ul>
      </section>}
    </DialogContent>
  </Dialog>;
}
