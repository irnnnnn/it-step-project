import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { formatBudgetMoney, MenuBudgetStatus } from '@/src/components/menu/MenuBudgetStatus';
import { roundUah } from '@/src/lib/retailMath';

const rowClass = 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2';

export function ShoppingFinance({ budget, storeName }: { budget: number; storeName: string }) {
  const { language, t } = useSettings();
  const { shoppingFinance: { cooking, shortage, quote }, planLoading, planUnavailable, menuConflictCount } = useCart();
  const unresolvedPlan = menuConflictCount > 0 || planUnavailable;
  const costsIncomplete = cooking.unpriced > 0 || unresolvedPlan;
  const missing = t('Потрібно уточнити', 'Needs confirmation');
  const money = (value: number) => formatBudgetMoney(value, language);
  const amount = (value: number | null, partial = false) =>
    planLoading ? '…' : value === null ? '—'
      : partial ? value > 0 ? t(`Від ${money(value)}`, `From ${money(value)}`) : missing
        : `≈ ${money(value)}`;
  const balance = roundUah(budget - quote.amountUah);
  const quoteIncomplete = quote.status === 'incomplete' || quote.status === 'unavailable' || unresolvedPlan;

  return (
    <section className="rounded-3xl border border-[#E3EAE4] bg-[#EDF4EE] p-4 sm:p-5 dark:border-[#2A372D] dark:bg-[#202A22]"
      aria-labelledby="shopping-finance-title">
      <h2 id="shopping-finance-title" className="font-serif text-xl font-semibold">{t('Вартість і бюджет', 'Costs and budget')}</h2>
      <p className="mt-1 text-xs text-[#5C695F] dark:text-[#A9B8AC]">{storeName} · {t('збережені ціни для Одеси', 'saved prices for Odesa')}</p>
      <dl className="mt-2 divide-y divide-[#D2DDD4] text-sm dark:divide-[#3A4B3E]">
        <div className={rowClass}>
          <dt>{t('Вартість інгредієнтів у рецептах', 'Cost of ingredients used in recipes')}</dt>
          <dd className="font-semibold tabular-nums">{amount(cooking.servings || unresolvedPlan ? cooking.amountUah : null, costsIncomplete)}</dd>
        </div>
        <div className={rowClass}>
          <dt>{t('У середньому за порцію страви', 'Average cost per dish serving')}</dt>
          <dd className="font-semibold tabular-nums">{unresolvedPlan ? missing : amount(cooking.perServingUah, costsIncomplete)}</dd>
        </div>
        <div className={rowClass}>
          <dt>{t('Вартість додаткових продуктів', 'Cost of extra ingredients')}</dt>
          <dd className="font-semibold tabular-nums">{amount(shortage.amountUah, shortage.unpriced > 0 || unresolvedPlan)}</dd>
        </div>
        <div className={rowClass}>
          <dt className="font-semibold">{t('Цілі упаковки у списку', 'Whole packs on the list')}</dt>
          <dd className="font-semibold tabular-nums">{amount(quote.basketUah, quote.basketUnpriced > 0 || unresolvedPlan)}</dd>
        </div>
        <div className={rowClass}>
          <dt>{t('Бюджет на тиждень', 'Weekly budget')}</dt>
          <dd className="font-semibold tabular-nums">{money(budget)}</dd>
        </div>
        <div className={rowClass}>
          <dt>{balance < 0 ? t('Перевищення бюджету', 'Over budget') : t('Залишок бюджету після закупівлі', 'Budget remaining after shopping')}</dt>
          <dd className="font-semibold tabular-nums">{planLoading ? '…' : quoteIncomplete && balance >= 0 ? missing : amount(Math.abs(balance), quoteIncomplete)}</dd>
        </div>
      </dl>
      <details className="mt-2 rounded-xl border border-[#D2DDD4] p-2.5 text-xs dark:border-[#3A4B3E]">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{t('Як розраховано суми', 'How costs are calculated')}</summary>
        <p className="my-2 leading-relaxed">{t(
          'Вартість рецептів враховує лише використану частину кожного продукту. Додаткові продукти оцінено пропорційно кількості після віднімання запасів. Чек включає цілі упаковки й додані товари.',
          'Recipe costs use only the portion of each ingredient needed. Extra ingredients are priced by the amount required after pantry stock. Checkout includes full packs and added products.',
        )}</p>
        {!planLoading && <MenuBudgetStatus quote={quote} budget={budget} />}
      </details>
    </section>
  );
}
