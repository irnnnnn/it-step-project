import { isServingCount, MAX_SERVINGS } from '@/src/lib/domainValidation';
import { useMemo, useState, type FormEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import type { MenuBudgetQuote } from '@/src/lib/menuBudget';
import { formatServings } from '@/src/lib/recipePortions';
import { MenuBudgetStatus } from '@/src/components/menu/MenuBudgetStatus';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

export interface ServingsRow {
  id: string;
  title: string;
  slot: string;
  servings: number;
  cooked: boolean;
  portion: boolean;
}

const stepClass = 'inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#D2DDD4] hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#3A4B3E] dark:hover:bg-[#202A22]';

/** Applies one serving count to the selected planned dishes. Cooked dishes are shown but cannot be selected. */
export function MenuServingsDialog({ rows, initialSelected, initialServings, description, weeklyBudget, estimate, onApply, onClose }: {
  rows: readonly ServingsRow[];
  initialSelected: readonly string[];
  initialServings: number;
  description?: string;
  weeklyBudget: number;
  estimate: (ids: ReadonlySet<string>, servings: number) => MenuBudgetQuote;
  onApply: (ids: ReadonlySet<string>, servings: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const { language, t } = useSettings();
  const [servings, setServings] = useState(String(initialServings));
  const [selected, setSelected] = useState(() => new Set(initialSelected.filter((id) => rows.some((row) => row.id === id && !row.cooked))));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const count = Number(servings);
  const valid = isServingCount(count) && selected.size > 0;
  const editable = rows.filter(({ cooked }) => !cooked);
  const changed = editable.filter(({ id, servings: current }) => selected.has(id) && current !== count).length;
  const quote = useMemo(() => valid ? estimate(selected, count) : undefined, [valid, estimate, selected, count]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      if (await onApply(selected, count)) onClose();
      else setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-w-lg">
        <form onSubmit={(event) => { void submit(event); }} className="space-y-4 overflow-y-auto p-5 sm:p-6">
          <div className="space-y-1.5 pr-10">
            <DialogTitle>{t('Порції в меню', 'Menu servings')}</DialogTitle>
            <DialogDescription>{description ?? t('Оберіть страви й нову кількість порцій для кожного прийому їжі.',
              'Choose dishes and the new number of servings for each meal.')}</DialogDescription>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t('Порцій на прийом їжі', 'Servings per meal')}
            <span className="flex items-center gap-2">
              <button type="button" className={stepClass} aria-label={t('Менше порцій', 'Fewer servings')}
                disabled={!isServingCount(count - 1)} onClick={() => setServings(String(count - 1))}><Minus className="size-4" aria-hidden="true" /></button>
              <input type="number" min="1" max={MAX_SERVINGS} step="1" inputMode="numeric" required value={servings}
                onChange={(event) => setServings(event.target.value)}
                className="h-11 w-24 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 text-center text-sm font-normal tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]" />
              <button type="button" className={stepClass} aria-label={t('Більше порцій', 'More servings')}
                disabled={!isServingCount(count + 1)} onClick={() => setServings(String(count + 1))}><Plus className="size-4" aria-hidden="true" /></button>
            </span>
          </label>
          <fieldset className="space-y-2">
            <legend className="flex w-full flex-wrap items-center justify-between gap-2 text-sm font-semibold">
              <span>{t('Страви', 'Dishes')}</span>
              <span className="flex gap-1">
                <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => setSelected(new Set(editable.map(({ id }) => id)))}>
                  {t('Обрати всі', 'Select all')}</Button>
                <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => setSelected(new Set())}>
                  {t('Зняти вибір', 'Clear selection')}</Button>
              </span>
            </legend>
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-[#E3EAE4] p-1.5 dark:border-[#3A4B3E]">
              {rows.map((row) => <li key={row.id}>
                <label className={`flex min-h-11 items-start gap-2 rounded-lg px-2 py-1.5 text-sm ${row.cooked ? 'opacity-60' : 'cursor-pointer hover:bg-[#EDF4EE] dark:hover:bg-[#202A22]'}`}>
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#568362]" disabled={row.cooked} checked={selected.has(row.id)}
                    onChange={(event) => setSelected((previous) => {
                      const next = new Set(previous);
                      if (event.target.checked) next.add(row.id);
                      else next.delete(row.id);
                      return next;
                    })} />
                  <span className="min-w-0">
                    <span className="block font-medium">{row.title}</span>
                    <span className="block text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                      {row.slot} · {formatServings(row.servings, language)}
                      {row.portion && ` · ${t('з готової партії', 'from a cooked batch')}`}
                      {row.cooked && ` · ${t('уже приготовано, не змінюється', 'already cooked, not changed')}`}
                    </span>
                  </span>
                </label>
              </li>)}
            </ul>
          </fieldset>
          <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">
            {t('Інгредієнти, КБЖУ, список покупок і вартість перераховуються автоматично. Для готових партій рахується одне приготування.',
              'Ingredients, nutrition, the shopping list and cost update automatically. A cooked batch is counted as one cooking.')}
          </p>
          {quote && <MenuBudgetStatus quote={quote} budget={weeklyBudget} heading={t('Оцінка після зміни', 'Estimate after this change')} />}
          {failed && <p role="alert" className="text-sm text-destructive">
            {t('Порції не збережено. Меню могло змінитися — спробуйте ще раз.', 'Servings were not saved. The menu may have changed — try again.')}
          </p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E3EAE4] pt-4 dark:border-[#2A372D]">
            <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={onClose}>{t('Скасувати', 'Cancel')}</Button>
            <Button type="submit" size="sm" disabled={!valid || saving || changed === 0}>
              {t(`Застосувати (${changed})`, `Apply (${changed})`)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
