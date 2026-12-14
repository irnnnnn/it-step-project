import { Wallet } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';
import type { MenuBudgetBreakdown } from '@/src/lib/menuBudgetBreakdown';
import { cn } from '@/src/lib/utils';

/** Separates what the week's dishes use, what is missing, what the packs cost and what is left of the limit. */
export function MenuWeeklyBudget({ breakdown, budget, storeLabel, pantryUsed }: {
  breakdown: MenuBudgetBreakdown;
  budget: number;
  storeLabel: string;
  pantryUsed: boolean;
}) {
  const { language, t } = useSettings();
  const money = (amount: number) => formatBudgetMoney(amount, language);
  const value = (amount: number, incomplete: boolean) => incomplete
    ? amount > 0 ? t(`від ${money(amount)}`, `from ${money(amount)}`) : t('потрібно уточнити', 'needs confirmation')
    : `≈ ${money(amount)}`;
  const over = breakdown.remainingUah !== null && breakdown.remainingUah < 0;
  const rows = [
    { id: 'ingredients', label: t('Інгредієнти всіх страв', 'Ingredients for all dishes'), amount: value(breakdown.ingredients.amountUah, breakdown.ingredients.incomplete),
      note: t('Пропорційно до порцій, без урахування запасів', 'Proportional to servings, before pantry stock') },
    { id: 'to-buy', label: t('Продукти, яких бракує', 'Missing ingredients'), amount: value(breakdown.toBuy.amountUah, breakdown.toBuy.incomplete),
      note: pantryUsed ? t('Лише відсутня кількість — запаси віднято один раз', 'Only the missing quantity — pantry stock subtracted once')
        : t('Запаси не враховуються в цьому плані', 'Pantry stock is not used in this plan') },
    { id: 'packages', label: t('Потрібні упаковки', 'Packs to buy'), amount: value(breakdown.packages.amountUah, breakdown.packages.incomplete),
      note: t('Цілі упаковки в магазині — основа бюджету', 'Whole store packs — the budget basis') },
    { id: 'remaining', label: over ? t('Перевищення бюджету', 'Over budget') : t('Залишок бюджету', 'Budget remaining'),
      amount: breakdown.remainingUah === null ? '—' : `${breakdown.packages.incomplete ? t('до ', 'up to ') : '≈ '}${money(Math.abs(breakdown.remainingUah))}`,
      note: t(`Ліміт ${money(budget)} на тиждень`, `${money(budget)} weekly limit`) },
  ];
  return (
    <details className="mt-3 rounded-2xl border border-[#E3EAE4] p-3 dark:border-[#3A4B3E]" data-testid="menu-weekly-budget">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 font-semibold">
        <Wallet className="size-4 text-[#568362]" aria-hidden="true" />{t('Бюджет тижня докладно', 'Weekly budget breakdown')}
      </summary>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((row) => <div key={row.id} className={cn('rounded-xl bg-[#EDF4EE] p-3 dark:bg-[#202A22]',
          row.id === 'remaining' && over && 'bg-[#FEF0E8] text-[#74392F] dark:bg-[#372522] dark:text-[#F0A698]')}>
          <dt className="text-xs font-semibold text-[#487253] dark:text-[#9AC9A6]">{row.label}</dt>
          <dd className="mt-1 font-serif text-lg font-semibold tabular-nums">{row.amount}</dd>
          <dd className="mt-0.5 text-xs text-[#5C695F] dark:text-[#A9B8AC]">{row.note}</dd>
        </div>)}
      </dl>
      <ul className="mt-3 space-y-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
        {breakdown.unpriced > 0 && <li className="font-medium text-[#8E4234] dark:text-[#F0A698]">
          {t(`Без підтвердженої ціни — ${breakdown.unpriced}. Їх вартість не входить у суми.`,
            `Without a confirmed price — ${breakdown.unpriced}. Their cost is not included in the totals.`)}
        </li>}
        {breakdown.referencePriced > 0 && <li>
          {t(`З довідковою ціною або кількістю — ${breakdown.referencePriced}.`, `With a reference price or quantity — ${breakdown.referencePriced}.`)}
        </li>}
        <li>{t(`Ціни «${storeLabel}» орієнтовні й можуть відрізнятися від цін у магазині сьогодні.`,
          `${storeLabel} prices are approximate and may differ from today’s shelf prices.`)}</li>
      </ul>
    </details>
  );
}
