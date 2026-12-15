import { useState } from 'react';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import type { PreparedMenuSource } from '@/src/lib/preparedDishes';

export type PreparedOption = { ref: string; source: PreparedMenuSource; title: string; available: number };

/**
 * Plans ready food from the fridge for one meal. Only dishes usable on that day are offered, and never more servings
 * than are still unreserved. Nothing is bought or cooked for such a meal.
 */
export function MenuPreparedDialog({ slotLabel, options, onSave, onClose }: {
  slotLabel: string;
  options: readonly PreparedOption[];
  onSave: (option: PreparedOption, servings: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useSettings();
  const [selected, setSelected] = useState(options[0]?.ref ?? '');
  const option = options.find(({ ref }) => ref === selected);
  const [servings, setServings] = useState(String(Math.min(2, option?.available ?? 1)));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const count = Number(servings);
  const valid = Boolean(option) && Number.isInteger(count) && count >= 1 && count <= (option?.available ?? 0);

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-w-md overflow-y-auto p-5 sm:p-7">
      <DialogTitle className="pr-12">{t('Додати готову страву з холодильника', 'Add a prepared dish from the fridge')}</DialogTitle>
      <DialogDescription>{slotLabel} · {t('Це не нове приготування: інгредієнти не купуються й не списуються.', 'This is not new cooking: no ingredients are bought or deducted.')}</DialogDescription>
      {options.length ? <form className="mt-4 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (!valid || !option || saving) return;
        setSaving(true);
        setFailed(false);
        void onSave(option, count).then((ok) => { if (ok) onClose(); else setFailed(true); }).finally(() => setSaving(false));
      }}>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t('Страва', 'Dish')}</legend>
          {options.map((item) => <label key={item.ref} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${selected === item.ref ? 'border-[#568362] bg-[#EDF4EE] dark:bg-[#202A22]' : 'border-input'}`}>
            <input type="radio" name="prepared-dish" value={item.ref} checked={selected === item.ref} onChange={() => {
              setSelected(item.ref);
              setServings(String(Math.min(Number(servings) || 1, item.available)));
            }} />
            <span className="min-w-0 flex-1 break-words">{item.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{t(`вільно ${item.available}`, `${item.available} free`)}</span>
          </label>)}
        </fieldset>
        <label className="block space-y-1 text-sm">{t('Порцій', 'Servings')}
          <input className="block min-h-11 w-full rounded-xl border border-input bg-background px-3 text-base" type="number" inputMode="numeric"
            min={1} max={option?.available} step={1} value={servings} onChange={(event) => setServings(event.target.value)} />
        </label>
        {!valid && option && <p role="status" className="text-sm text-[#8E4234] dark:text-[#F0A698]">
          {t(`Можна запланувати від 1 до ${option.available} порцій.`, `You can plan 1 to ${option.available} servings.`)}
        </p>}
        {failed && <p role="alert" className="text-sm text-[#8E4234] dark:text-[#F0A698]">
          {t('Не вдалося додати. Можливо, порції вже використали або запланували на іншому пристрої.', 'Could not add. The servings may already be used or planned on another device.')}
        </p>}
        <Button type="submit" disabled={!valid || saving}>{t('Додати в меню', 'Add to menu')}</Button>
      </form> : <p role="status" className="mt-4 text-sm">
        {t('На цей день немає готових страв із вільними порціями.', 'No prepared dishes with free servings for this day.')}
      </p>}
    </DialogContent>
  </Dialog>;
}
