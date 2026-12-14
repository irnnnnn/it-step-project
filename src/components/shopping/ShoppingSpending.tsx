import { useId, useMemo, useState, type FormEvent } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import { Button } from '@/src/components/ui/button';
import { toKopiykas } from '@/src/lib/retailMath';
import type { PurchaseCandidate } from '@/src/lib/inventoryTransactions';
import { actualPriceOf, lineTotalKopecks, parseKopecks, priceBases, summarizeSpending, type PriceBasis, type SpendingLine } from '@/src/lib/shoppingTrips';
import { cn } from '@/src/lib/utils';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const muted = 'text-[#5C695F] dark:text-[#A9B8AC]';

/** Spending figures for the active list. Catalogue prices are reference estimates; actual prices come only from the person. */
export function useShoppingSpending(budgetUah: number) {
  const { cartItems, customItems, unpricedPurchaseRows, purchasedItems, actualPrices } = useCart();
  return useMemo(() => {
    const actual = (source: PurchaseCandidate['source'], id: string) => {
      const line = purchasedItems.find((item) => item.source === source && item.id === id);
      return line ? actualPriceOf(actualPrices, line)?.totalKopecks ?? null : null;
    };
    const lines: SpendingLine[] = [
      ...cartItems.map(({ product, lineTotalUah, checked }) => ({ purchased: checked, estimateKopecks: toKopiykas(lineTotalUah),
        actualKopecks: checked ? actual('store', product.pantryMatchId) : null })),
      ...unpricedPurchaseRows.map(({ id, token }) => ({ purchased: Boolean(token), estimateKopecks: null,
        actualKopecks: token ? actual('unpriced', id) : null })),
      ...customItems.map(({ id, checked }) => ({ purchased: checked, estimateKopecks: null, actualKopecks: checked ? actual('custom', id) : null })),
    ];
    return summarizeSpending(lines, budgetUah);
  }, [cartItems, customItems, unpricedPurchaseRows, purchasedItems, actualPrices, budgetUah]);
}

export function SpendingSummary({ budget, compact = false, showProgress = true }: { budget: number; compact?: boolean; showProgress?: boolean }) {
  const { language, t } = useSettings();
  const spending = useShoppingSpending(budget);
  const money = (kopecks: number) => formatBudgetMoney(kopecks / 100, language);
  const unknown = (count: number) => count ? t(` · без ціни: ${count}`, ` · no price: ${count}`) : '';
  const progress = spending.lines ? Math.round(spending.purchased / spending.lines * 100) : 0;
  const rows: [string, string, string?][] = [
    [t('Орієнтовно за довідковими цінами', 'Estimate from reference prices'), `${money(spending.estimatedKopecks)}${unknown(spending.estimateUnknown)}`],
    // Nothing is shown as paid until at least one actual price is known: an unknown price is not zero.
    [t('Фактично сплачено', 'Actually paid'), spending.purchased > spending.actualUnknown
      ? `${money(spending.actualKopecks)}${unknown(spending.actualUnknown)}` : `—${unknown(spending.actualUnknown)}`],
    [t('Різниця з оцінкою', 'Difference from estimate'), spending.compared
      ? `${spending.differenceKopecks > 0 ? '+' : spending.differenceKopecks < 0 ? '−' : ''}${money(Math.abs(spending.differenceKopecks))}`
      : '—', spending.compared ? t(`за ${spending.compared} поз. з обома цінами`, `over ${spending.compared} items with both prices`) : undefined],
    [spending.budgetLeftKopecks < 0 ? t('Перевищення бюджету', 'Over budget') : t('Залишок бюджету', 'Budget left'),
      `${spending.budgetLeftPartial ? '≈ ' : ''}${money(Math.abs(spending.budgetLeftKopecks))}`,
      spending.budgetLeftPartial ? t('без урахування позицій без ціни', 'excluding items without a price') : undefined],
  ];
  return (
    <section aria-label={t('Фактичні витрати', 'Actual spending')}
      className={cn('rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] dark:border-[#2A372D] dark:bg-[#181F1A]', compact ? 'p-3' : 'p-4 sm:p-5')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={cn('font-serif font-semibold', compact ? 'text-base' : 'text-xl')}>{t('Фактичні витрати', 'Actual spending')}</h2>
        {showProgress && <p role="status" className="text-sm font-semibold tabular-nums">
          {t(`Придбано ${spending.purchased} із ${spending.lines}`, `Purchased ${spending.purchased} of ${spending.lines}`)}
        </p>}
      </div>
      {showProgress && <div role="progressbar" aria-label={t('Прогрес покупок', 'Shopping progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#E3EAE4] dark:bg-[#2A372D]">
        <div className="h-full rounded-full bg-[#568362] transition-[width] motion-reduce:transition-none dark:bg-[#82B38E]" style={{ width: `${progress}%` }} />
      </div>}
      <dl className="mt-2 space-y-1 text-sm">
        {rows.map(([label, value, note]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2">
          <dt className={muted}>{label}</dt>
          <dd className="ml-auto text-right font-semibold tabular-nums">{value}{note && <span className={cn('block text-xs font-normal', muted)}>{note}</span>}</dd>
        </div>)}
      </dl>
      {!compact && <p className={cn('mt-2 text-xs', muted)}>{t(
        'Довідкові ціни взято зі збереженого каталогу, вони не є підтвердженими цінами магазину. Невідома ціна не рахується як нуль.',
        'Reference prices come from the saved catalogue and are not confirmed store prices. An unknown price is never counted as zero.')}</p>}
    </section>
  );
}

const basisLabels: Record<PriceBasis, [string, string]> = {
  line: ['за всю позицію', 'for the whole line'], pack: ['за упаковку', 'per pack'], kg: ['за кг', 'per kg'],
  l: ['за л', 'per L'], piece: ['за шт.', 'per piece'],
};

/** Enter the actual price of a checked line. The line total is computed once and stored; it is never multiplied again. */
export function ActualPriceEditor({ line, packages, name }: { line: PurchaseCandidate; packages: number | null; name: string }) {
  const { language, t } = useSettings();
  const { actualPrices, setActualPrice } = useCart();
  const saved = actualPriceOf(actualPrices, line);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [basis, setBasis] = useState<PriceBasis>('line');
  const [error, setError] = useState(false);
  const id = useId();
  const purchase = { packages, amount: line.amount ?? null };
  const bases = priceBases(purchase);
  const kopecks = parseKopecks(text);
  const total = kopecks === null ? null : lineTotalKopecks(basis, kopecks, purchase);
  const money = (value: number) => formatBudgetMoney(value / 100, language);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kopecks === null || total === null) return;
    const ok = await setActualPrice(line, { basis, priceKopecks: kopecks, packages, amount: line.amount ?? null });
    setError(!ok);
    if (ok) setOpen(false);
  }

  if (!open) return (
    <div className="ml-11 flex flex-wrap items-center gap-2 pb-1 text-xs">
      <span className={saved ? 'font-semibold tabular-nums' : muted}>
        {saved ? t(`Сплачено ${money(saved.totalKopecks)}`, `Paid ${money(saved.totalKopecks)}`) : t('Фактичну ціну не вказано', 'Actual price not entered')}
      </span>
      <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => {
        setText(saved ? String(saved.priceKopecks / 100) : '');
        setBasis(saved && bases.includes(saved.basis) ? saved.basis : 'line');
        setOpen(true);
      }} aria-label={t(`Фактична ціна · ${name}`, `Actual price · ${name}`)}>
        {saved ? t('Змінити ціну', 'Edit price') : t('Вказати ціну', 'Add price')}
      </Button>
      {saved && <Button type="button" variant="ghost" size="sm" className="min-h-11"
        aria-label={t(`Прибрати ціну · ${name}`, `Remove price · ${name}`)} onClick={() => { void setActualPrice(line, null); }}>
        {t('Прибрати', 'Remove')}
      </Button>}
    </div>
  );
  return (
    <form className="ml-11 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 pb-2" onSubmit={(event) => { void save(event); }}>
      <label className="text-xs font-semibold" htmlFor={`${id}-price`}>{t('Сплачено, ₴', 'Paid, UAH')}
        <input id={`${id}-price`} className={cn(field, 'mt-1')} inputMode="decimal" autoComplete="off" value={text} autoFocus
          aria-label={t(`Фактична ціна, ₴ · ${name}`, `Actual price, UAH · ${name}`)} aria-invalid={Boolean(text) && kopecks === null}
          onChange={(event) => setText(event.target.value)} />
      </label>
      <label className="text-xs font-semibold" htmlFor={`${id}-basis`}>{t('Ціна', 'Price')}
        <select id={`${id}-basis`} className={cn(field, 'mt-1')} value={basis} onChange={(event) => setBasis(event.target.value as PriceBasis)}
          aria-label={t(`Основа ціни · ${name}`, `Price basis · ${name}`)}>
          {bases.map((value) => <option key={value} value={value}>{t(...basisLabels[value])}</option>)}
        </select>
      </label>
      <p className={cn('col-span-2 text-xs tabular-nums', muted)} aria-live="polite">
        {text && kopecks === null ? t('Введіть ціну, наприклад 45,90.', 'Enter a price such as 45.90.')
          : total !== null && basis !== 'line' ? t(`Разом за позицію: ${money(total)}`, `Line total: ${money(total)}`) : ''}
      </p>
      {error && <p role="alert" className="col-span-2 text-xs text-[#8E4234] dark:text-[#F0A698]">
        {t('Не вдалося зберегти ціну: позицію вже змінено.', 'Could not save the price: the item has changed.')}
      </p>}
      <div className="col-span-2 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setOpen(false)}>{t('Скасувати', 'Cancel')}</Button>
        <Button type="submit" size="sm" className="min-h-11" disabled={total === null}>{t('Зберегти ціну', 'Save price')}</Button>
      </div>
    </form>
  );
}
