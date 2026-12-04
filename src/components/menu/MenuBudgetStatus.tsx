import { useSettings, type AppLanguage } from '@/src/context/SettingsContext';
import type { MenuBudgetQuote } from '@/src/lib/menuBudget';
import { roundUah } from '@/src/lib/retailMath';
import { cn } from '@/src/lib/utils';

export function formatBudgetMoney(amount: number, language: AppLanguage) {
  return `${amount.toLocaleString(language, { maximumFractionDigits: 2 })}\u00a0${language === 'uk' ? '₴' : 'UAH'}`;
}

export function MenuBudgetStatus({ quote, budget, heading }: {
  quote: MenuBudgetQuote;
  budget: number;
  heading?: string;
}) {
  const { language, t } = useSettings();
  const money = (amount: number) => formatBudgetMoney(amount, language);
  const over = quote.amountUah > budget;
  return (
    <div className={cn('space-y-1 rounded-xl border px-3 py-2.5 text-sm', over || quote.unresolved > 0
      ? 'border-[#EBCFBF] bg-[#FEF0E8] text-[#74392F] dark:border-[#65443C] dark:bg-[#372522] dark:text-[#F0A698]'
      : 'border-[#D2DDD4] bg-[#EDF4EE] text-[#334A38] dark:border-[#3A4B3E] dark:bg-[#202A22] dark:text-[#C5D9C9]')}>
      <p className="font-semibold tabular-nums">
        {heading ?? t('Оцінка закупівлі за тиждень', 'Estimated weekly shopping')}{' '}
        {quote.unresolved > 0 && quote.amountUah === 0 ? t('потребує уточнення', 'needs confirmation')
          : `${quote.unresolved > 0 ? t('від', 'from') : '≈'} ${money(quote.amountUah)}`} / {money(budget)}
      </p>
      {over && <p>{t(`Понад бюджет на ${money(roundUah(quote.amountUah - budget))}.`, `Over budget by ${money(roundUah(quote.amountUah - budget))}.`)}</p>}
      {quote.reserveUah > 0 && <p className="text-xs">
        {t(`У суму включено резерв ${money(quote.reserveUah)} на упаковки для довідкових кількостей і продуктів «за смаком».`,
           `Includes a ${money(quote.reserveUah)} pack allowance for reference quantities and ingredients listed to taste.`)}
      </p>}
      {quote.estimatedIngredients > 0 && quote.reserveUah === 0 && <p className="text-xs">
        {t('Для частини інгредієнтів використано довідкові кількості.', 'Some ingredient quantities use reference measurements.')}
      </p>}
      {quote.unresolved > 0 && <p className="text-xs">
        {t(`Позицій із невідомою вартістю — ${quote.unresolved}. Повну суму ще потрібно уточнити.`,
           `Unpriced items — ${quote.unresolved}. The full total still needs confirmation.`)}
      </p>}
    </div>
  );
}
