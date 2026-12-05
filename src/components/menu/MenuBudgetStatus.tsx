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
  const partial = quote.status === 'incomplete' || quote.status === 'unavailable';
  const label = {
    verified: t('За підтвердженими цінами', 'Based on verified prices'),
    reference: t('Містить довідкові оцінки', 'Includes reference estimates'),
    incomplete: t('Неповна вартість', 'Partial cost'),
    unavailable: t('Вартість недоступна', 'Cost unavailable'),
  }[quote.status];
  return (
    <div className={cn('space-y-1 rounded-xl border px-3 py-2.5 text-sm', over || partial
      ? 'border-[#EBCFBF] bg-[#FEF0E8] text-[#74392F] dark:border-[#65443C] dark:bg-[#372522] dark:text-[#F0A698]'
      : 'border-[#D2DDD4] bg-[#EDF4EE] text-[#334A38] dark:border-[#3A4B3E] dark:bg-[#202A22] dark:text-[#C5D9C9]')}>
      <p className="font-semibold tabular-nums">
        {heading ?? t('Оцінка закупівлі за тиждень', 'Estimated weekly shopping')}{' '}
        {quote.status === 'unavailable' ? t('потребує уточнення', 'needs confirmation')
          : `${partial ? t('від', 'from') : quote.status === 'reference' ? '≈' : ''} ${money(quote.amountUah)}`} / {money(budget)}
      </p>
      <p className="text-xs">{label}</p>
      {Boolean(quote.conflicts) && <p className="text-xs">
        {t(`Конфліктних страв — ${quote.conflicts}. Замініть або видаліть їх у меню.`,
           `Conflicting dishes — ${quote.conflicts}. Replace or remove them in My Menu.`)}
      </p>}
      {over && <p>{t(`Понад бюджет на ${money(roundUah(quote.amountUah - budget))}.`, `Over budget by ${money(roundUah(quote.amountUah - budget))}.`)}</p>}
      {quote.reserveUah > 0 && <p className="text-xs">
        {t(`У списку покупок — ${money(quote.basketUah)}. Резерв до бюджету — ${money(quote.reserveUah)} на довідкові кількості, продукти «за смаком» і залишок потреби після ручних змін.`,
           `Shopping list subtotal — ${money(quote.basketUah)}. Budget allowance — ${money(quote.reserveUah)} for reference quantities, ingredients listed to taste and quantities still needed after edits.`)}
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
