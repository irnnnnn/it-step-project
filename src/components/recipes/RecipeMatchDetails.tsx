import { useSettings } from '@/src/context/SettingsContext';
import type { RecipeMatch } from '@/src/lib/recipeMatching';
import { cn } from '@/src/lib/utils';

export function PantryMatchBadge({ match }: { match: RecipeMatch }) {
  const { t } = useSettings();
  const labels = {
    empty: t('Потрібно придбати інгредієнти', 'Ingredients to buy'),
    full: t('100% · Усе є вдома', '100% · Everything in the pantry'),
    partial: t(`${match.percent}% за запасами`, `${match.percent}% pantry match`),
    unknown: t('Уточніть кількість запасів', 'Confirm pantry quantities'),
    missing: t('Бракує потрібних продуктів', 'Required ingredients missing'),
  };
  return (
    <span className={cn(
      'rounded-lg px-2 py-1 text-right normal-case tracking-normal tabular-nums',
      match.fullyCovered
        ? 'bg-[#EDF4EE] dark:bg-[#202A22] text-[#487253] dark:text-[#9AC9A6]'
        : 'text-[#5C695F] dark:text-[#A9B8AC]',
    )}>
      {labels[match.pantryStatus]}
    </span>
  );
}

export function RecipeShoppingEstimate({ match }: { match: RecipeMatch }) {
  const { language, t } = useSettings();
  const money = (value: number) => `${value.toLocaleString(language, { maximumFractionDigits: 2 })} ${t('₴', 'UAH')}`;
  const amount = money(match.basketUah);
  return (
    <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
      {match.fullyCovered
        ? t('Докупити нічого не потрібно', 'No groceries needed')
        : match.basketUnpriced === 0
          ? t(`Докупити приблизно на ${amount}`, `Estimated groceries ${amount}`)
          : match.basketUah > 0
            ? t(`Докупівля від ${amount} · Неповна сума`, `Groceries from ${amount} · Partial total`)
            : t('Вартість докупки треба уточнити', 'Grocery cost needs confirmation')}
      {match.basketReference > 0 && <span className="block">
        {t('Є довідкові ціни.', 'Includes reference prices.')}
      </span>}
      {match.reserveUah > 0 && <span className="block">
        {t(`Окремий резерв на невідміряні покупки — ${money(match.reserveUah)}.`,
          `Separate allowance for unmeasured purchases — ${money(match.reserveUah)}.`)}
      </span>}
      {match.pantryStatus === 'partial' && match.unknownQuantities > 0 &&
        <span className="block">{t('Частину залишків треба уточнити.', 'Some pantry quantities need confirmation.')}</span>}
    </p>
  );
}
