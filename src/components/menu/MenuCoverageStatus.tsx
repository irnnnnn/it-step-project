import { useSettings } from '@/src/context/SettingsContext';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import { localizeMeal, localizeWeekDay } from '@/src/data/translations';
import type { assessMenuCoverage } from '@/src/lib/mealPlan';
import { Button } from '@/src/components/ui/button';
import { formatBudgetMoney } from '@/src/components/menu/MenuBudgetStatus';

interface MenuCoverageStatusProps {
  coverage: ReturnType<typeof assessMenuCoverage>;
  onAddSuggested: () => void;
  onReviewSchedule: () => void;
  onReviewRestrictions: () => void;
  onReviewBudget: () => void;
  onReviewPantry: () => void;
  onReviewStore: () => void;
  onOpenMenu: () => void;
}

export function MenuCoverageStatus({
  coverage, onAddSuggested, onReviewSchedule, onReviewRestrictions, onReviewBudget,
  onReviewPantry, onReviewStore, onOpenMenu,
}: MenuCoverageStatusProps) {
  const { language, t } = useSettings();
  const { filled, total, counts, closestOverBudgetUah, suggestion } = coverage;
  const day = WEEK_DAYS.find(({ id }) => id === suggestion?.slot.day);
  const meal = MEAL_OPTIONS.find(({ id }) => id === suggestion?.slot.meal);
  const money = (amount: number) => formatBudgetMoney(amount, language);
  if (!total) return (
    <div className="mt-3 text-sm">
      <p>{t('Оберіть дні та прийоми їжі для автопідбору.', 'Select days and meals to generate a menu.')}</p>
      <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onReviewSchedule}>
        {t('Налаштувати розклад', 'Set up the schedule')}
      </Button>
    </div>
  );

  return (
    <div className="mt-3 space-y-2 text-sm text-[#4A584D] dark:text-[#C5D1C7]">
      <p role="status" className="font-semibold">{t(`Заповнено ${filled} із ${total} прийомів їжі`, `${filled} of ${total} meal slots filled`)}</p>
      {filled < total && (
        <>
          <ul className="list-disc space-y-1 pl-5">
            {counts.restrictions > 0 && <li>{t(
              `Прийомів без сумісних рецептів — ${counts.restrictions}. Враховано тип харчування, алергени, небажані продукти, техніку, час і складність.`,
              `For ${counts.restrictions} slots, there are no recipes that match your diet, allergens, disliked foods, appliances, time limit and difficulty.`,
            )}</li>}
            {counts.budget > 0 && <li>
              {t(`Прийомів, для яких доповнення перевищує бюджет — ${counts.budget}.`, `Adding to ${counts.budget} slots exceeds the current budget.`)}
              {closestOverBudgetUah !== undefined && ' '}
              {closestOverBudgetUah !== undefined && t(
                `Найдешевший наступний варіант потребує ще ${money(closestOverBudgetUah)}.`,
                `The cheapest next addition needs another ${money(closestOverBudgetUah)}.`,
              )}
            </li>}
            {counts.pricing > 0 && <li>{t(
              `Прийомів, для яких треба уточнити ціни або запаси — ${counts.pricing}.`,
              `For ${counts.pricing} slots, prices or pantry quantities need confirmation to check the budget.`,
            )}</li>}
            {counts.replace > 0 && <li>{t(
              `Прийомів зі стравами, які потребують заміни за поточними налаштуваннями — ${counts.replace}.`,
              `${counts.replace} slots contain dishes that need a swap under your current settings.`,
            )}</li>}
            {counts.available > 0 && <li>{t(
              `Прийомів з окремими варіантами в межах бюджету — ${counts.available}.`,
              `${counts.available} slots have individual options within the current budget.`,
            )}</li>}
          </ul>
          {suggestion && day && meal && (
            <div className="rounded-lg bg-[#FDFCFA] p-2.5 dark:bg-[#181F1A]">
              <p className="text-xs">{localizeWeekDay(day, language).fullLabel} · {localizeMeal(meal, language).label} · ≈ {money(suggestion.quote.amountUah)}</p>
              <Button type="button" variant="outline" size="sm" className="mt-1.5 h-auto min-h-9 max-w-full whitespace-normal text-left"
                onClick={onAddSuggested}>
                {t(`Додати «${suggestion.recipe.title}»`, `Add “${suggestion.recipe.english.title}”`)}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onReviewSchedule}>{t('Змінити дні або прийоми', 'Change days or meals')}</Button>
            {counts.budget > 0 && <>
              <Button type="button" variant="outline" size="sm" onClick={onReviewBudget}>{t('Змінити бюджет', 'Change budget')}</Button>
              <Button type="button" variant="outline" size="sm" onClick={onReviewPantry}>{t('Уточнити запаси', 'Review pantry')}</Button>
            </>}
            {counts.pricing > 0 && <>
              <Button type="button" variant="outline" size="sm" onClick={onReviewStore}>{t('Порівняти магазини', 'Compare stores')}</Button>
              {counts.budget === 0 && <Button type="button" variant="outline" size="sm" onClick={onReviewPantry}>{t('Уточнити запаси', 'Review pantry')}</Button>}
            </>}
            {counts.restrictions > 0 && <Button type="button" variant="outline" size="sm" onClick={onReviewRestrictions}>{t('Перевірити налаштування', 'Review settings')}</Button>}
            {counts.replace > 0 && <Button type="button" variant="outline" size="sm" onClick={onOpenMenu}>{t('Замінити страву в меню', 'Swap a dish in the menu')}</Button>}
          </div>
        </>
      )}
    </div>
  );
}
