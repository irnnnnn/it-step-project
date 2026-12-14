import { useMemo, useState } from 'react';
import type { RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import { Check, RefreshCw } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { useCookbook } from '@/src/context/CookbookContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import type { SubstitutionCategory } from '@/src/data/ingredientSubstitutionRules';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeRecipe } from '@/src/data/translations';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { getResolvedMenuSelections, resolveMenuEntries } from '@/src/lib/mealPlan';
import { formatIngredientAmount, scaleIngredientAmount } from '@/src/lib/recipePortions';
import { estimateRecipeServingCost, getRecipePriceIndex, type RecipeServingCost } from '@/src/lib/recipeServingCost';
import { applyRecipeSubstitutions, getSubstituteAmount, getSubstitutionRules, isSubstitutionCompatible } from '@/src/lib/recipeSubstitutions';
import { getSubstituteAvailability, sameDishAmounts, selectionDate } from '@/src/lib/substitutionAvailability';
import type { DemoRecipe } from '@/src/types/navigation';

const publicCatalog = new Map(PLANNER_RECIPES.map((item) => [item.id, item]));

const categoryLabels: Record<SubstitutionCategory, [string, string]> = {
  dairy: ['Молочні продукти', 'Dairy'], meat: ['М’ясо та птиця', 'Meat and poultry'], vegetables: ['Овочі та зелень', 'Vegetables and herbs'],
  grains: ['Крупи', 'Grains'], pasta: ['Макаронні вироби', 'Pasta'], flour: ['Борошно й загусники', 'Flour and thickeners'],
  fats: ['Жири та олії', 'Fats and oils'], spices: ['Спеції', 'Spices'], sauces: ['Соуси', 'Sauces'], baking: ['Хліб і випічка', 'Bread and baking'],
};

export function IngredientSubstitutionDialog({ source, index, servings, choices, scope, menuEntryId, onApply, onClose }: {
  source: DemoRecipe; index: number; servings: number; choices: RecipeSubstitutionChoices | undefined;
  scope: 'menu' | 'cooking' | 'recipe'; menuEntryId?: string; onApply: (ruleId: string | null, remember: boolean) => void; onClose: () => void;
}) {
  const { language, t } = useSettings();
  const { recipeRestrictions, menuEntries, menuWeek } = usePlanner();
  const { personalCatalog } = useCookbook();
  const [remember, setRemember] = useState(false);
  const { usableStock, pantryLots, pantryDay, selectedStore, preparedMenuBatches } = useCart();
  const ingredient = localizeRecipe(source, language).ingredients[index];
  const required = scaleIngredientAmount(ingredient.amount, source.baseServings, servings);
  const selected = choices?.[index];
  const eligible = required ? getSubstitutionRules(source, index).filter((rule) => isSubstitutionCompatible(source, rule, recipeRestrictions)) : [];
  const prices = getRecipePriceIndex(selectedStore ?? SUPERMARKETS[0]);
  const entry = menuEntries.find(({ id }) => id === menuEntryId);
  // Planned dishes keep their share of the pantry. The dish being changed, and dishes already cooked, are not counted.
  const planned = useMemo(() => {
    const catalog = new Map([...publicCatalog, ...personalCatalog]);
    return getResolvedMenuSelections(resolveMenuEntries(menuEntries, catalog, recipeRestrictions, undefined, preparedMenuBatches), menuEntryId, preparedMenuBatches);
  }, [menuEntries, personalCatalog, recipeRestrictions, preparedMenuBatches, menuEntryId]);
  const cookingDay = scope === 'menu' && entry ? selectionDate(entry, menuWeek, pantryDay) : pantryDay;
  const costLabel = ({ amountUah, unpriced }: RecipeServingCost) => {
    const price = amountUah.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return unpriced && !amountUah ? t('Оцінка недоступна', 'Estimate unavailable')
      : `${unpriced ? t('Від', 'From') : '≈'} ${price} ${t('₴/порц.', 'UAH/serving')}`;
  };

  function apply(ruleId: string | null) {
    onApply(ruleId, remember);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl">
        <div className="space-y-4 overflow-y-auto p-4 sm:p-7">
          <div className="space-y-1 pr-12">
            <DialogTitle>{t('Чим замінити?', 'What can I substitute?')}</DialogTitle>
            <DialogDescription>{ingredient.name}{required && ` · ${formatIngredientAmount(required, language)}`}</DialogDescription>
          </div>

          {!eligible.length && <p role="status" className="rounded-xl bg-[#EDF4EE] p-3 text-sm dark:bg-[#202A22]">
            {t('Для цього інгредієнта немає перевіреної заміни, яка відповідає вашим алергіям, винятковим продуктам і налаштуванням харчування.',
               'There is no verified substitute for this ingredient that fits your allergies, excluded foods and food preferences.')}
          </p>}
          {eligible.length > 0 && <p className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {scope === 'menu' ? t('Заміна оновить лише цей прийом їжі та його продукти в списку покупок. Рецепт у каталозі не зміниться.',
              'This changes only this meal and its shopping requirements. The catalog recipe stays the same.')
              : t('Заміна діятиме для цього приготування. Рецепт у каталозі не зміниться.', 'This substitution applies to this cooking session. The catalog recipe stays the same.')}
          </p>}
          {scope === 'recipe' && eligible.length > 0 && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            {t('Також запам’ятати як типову заміну', 'Also remember as my default')}
          </label>}
          {required && eligible.map((rule) => {
            const amount = getSubstituteAmount(required, rule);
            const stock = getSubstituteAvailability({
              ingredientId: rule.to, amount, on: cookingDay, lots: pantryLots, fallback: usableStock[rule.to], planned, menuWeek,
              sameDish: sameDishAmounts(source, index, rule.to, servings),
            });
            const status = {
              enough: t('Вдома достатньо', 'Enough at home'),
              partial: t('Вдома є лише частина', 'Only part of it is at home'),
              reserved: t('Вдома є, але запас уже потрібен іншим стравам', 'At home, but already needed for other dishes'),
              missing: t('Вдома немає', 'Not at home'),
              unknown: t('Вдома є, кількість невідома', 'At home, amount unknown'),
              incompatible: t('Вдома є, але в інших одиницях — перевірте вручну', 'At home in other units — check manually'),
            }[stock.kind];
            const preview = applyRecipeSubstitutions(source, { ...choices, [index]: rule.id }, recipeRestrictions);
            const applied = selected === rule.id;
            const [categoryUk, categoryEn] = categoryLabels[rule.category];
            return (
              <article key={rule.id} className="space-y-3 rounded-2xl border border-[#D2DDD4] p-3.5 dark:border-[#3A4B3E] sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <h3 className="font-serif text-lg font-semibold">{rule.name[language]}</h3>
                  <span className="font-semibold tabular-nums text-[#487253] dark:text-[#9AC9A6]">{formatIngredientAmount(amount, language)}</span>
                </div>
                <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t(categoryUk, categoryEn)}{rule.ratio !== 1 &&
                  ` · ${t(`співвідношення ${rule.ratio}:1 у тих самих одиницях`, `ratio ${rule.ratio}:1 in the same units`)}`}</p>
                {(rule.method || rule.safety) && <div className="space-y-1 rounded-xl bg-[#FBF3E8] p-3 text-sm text-[#5B3A12] dark:bg-[#2E2618] dark:text-[#F2D6A8]">
                  {rule.method && <p><span className="font-semibold">{t('Зміна приготування: ', 'Cooking change: ')}</span>{rule.method[language]}</p>}
                  {rule.safety && <p><span className="font-semibold">{t('Безпека: ', 'Safety: ')}</span>{rule.safety[language]}</p>}
                </div>}
                <dl className="space-y-2 text-sm">
                  <div><dt className="font-semibold">{t('Коли підходить', 'Works for')}</dt><dd>{rule.context[language]}</dd></div>
                  <div><dt className="font-semibold">{t('Не використовуйте для', 'Do not use for')}</dt><dd>{rule.notFor[language]}</dd></div>
                  <div><dt className="font-semibold">{t('Як використати', 'How to use it')}</dt><dd>{rule.instructions[language]}</dd></div>
                  <div><dt className="font-semibold">{t('Смак і консистенція', 'Flavor and texture')}</dt><dd>{rule.effect[language]}</dd></div>
                  <div><dt className="sr-only">{t('Домашні запаси', 'Pantry stock')}</dt><dd className="font-medium text-[#487253] dark:text-[#9AC9A6]">
                    {status}{stock.free && stock.kind !== 'enough' && stock.free.value > 0 && ` · ${t('доступно', 'available')} ${formatIngredientAmount(stock.free, language)}`}
                    {stock.reserved && ` · ${t('уже заплановано', 'already planned')} ${formatIngredientAmount(stock.reserved, language)}`}
                    {stock.expiredExcluded && <span className="block text-xs font-normal">{t('Прострочені партії не враховано.', 'Expired lots are not counted.')}</span>}
                  </dd></div>
                  <div><dt className="font-semibold">{t('Орієнтовна вартість порції', 'Estimated cost per serving')}</dt><dd className="tabular-nums">{costLabel(estimateRecipeServingCost(preview, prices))}</dd></div>
                  <div><dt className="font-semibold">{t('КБЖВ', 'Nutrition')}</dt><dd>{preview.ingredientVariant?.nutrition === 'estimated'
                    ? t('Перераховано орієнтовно.', 'Recalculated as an estimate.')
                    : t('Недоступна після заміни: немає перевірених даних для точного перерахунку.', 'Unavailable after this substitution: there is no verified data for an exact recalculation.')}</dd></div>
                </dl>
                <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('Звірте склад і сліди алергенів на упаковці. Застосунок не гарантує відсутність алергенів.',
                  'Check the package for ingredients and allergen traces. The app cannot guarantee a product is allergen-free.')}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a href={rule.source} target="_blank" rel="noreferrer" className="text-xs font-medium text-[#487253] underline dark:text-[#9AC9A6]">{t('Джерело рекомендації', 'Source for this substitution')}</a>
                  {applied ? <span className="inline-flex items-center gap-1 text-sm"><Check className="size-4" aria-hidden="true" />{t('Застосовано', 'Applied')}</span>
                    : <Button type="button" size="sm" onClick={() => apply(rule.id)}>{t('Підтвердити заміну', 'Confirm substitution')}</Button>}
                </div>
              </article>
            );
          })}
          {selected && <Button type="button" variant="outline" size="sm" onClick={() => apply(null)}>
            <RefreshCw className="size-4" aria-hidden="true" />{t('Повернути початковий продукт', 'Restore original ingredient')}
          </Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
