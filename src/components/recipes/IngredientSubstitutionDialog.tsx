import { pantryStockForAmount } from '@/src/lib/pantryLots';
import { useState } from 'react';
import type { RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import { Check, RefreshCw } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeRecipe } from '@/src/data/translations';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { formatIngredientAmount, scaleIngredientAmount } from '@/src/lib/recipePortions';
import { estimateRecipeServingCost, getRecipePriceIndex, type RecipeServingCost } from '@/src/lib/recipeServingCost';
import { applyRecipeSubstitutions, getSubstituteAmount, getSubstituteStock, getSubstitutionRules, isSubstitutionCompatible } from '@/src/lib/recipeSubstitutions';
import type { DemoRecipe } from '@/src/types/navigation';

export function IngredientSubstitutionDialog({ source, index, servings, choices, scope, onApply, onClose }: {
  source: DemoRecipe; index: number; servings: number; choices: RecipeSubstitutionChoices | undefined;
  scope: 'menu' | 'cooking' | 'recipe'; onApply: (ruleId: string | null, remember: boolean) => void; onClose: () => void;
}) {
  const { language, t } = useSettings();
  const { recipeRestrictions } = usePlanner();
  const [remember, setRemember] = useState(false);
  const { usableStock, pantryLots, pantryDay, selectedStore } = useCart();
  const ingredient = localizeRecipe(source, language).ingredients[index];
  const required = scaleIngredientAmount(ingredient.amount, source.baseServings, servings);
  const selected = choices?.[index];
  const eligible = required ? getSubstitutionRules(source, index).filter((rule) => isSubstitutionCompatible(source, rule, recipeRestrictions)) : [];
  const prices = getRecipePriceIndex(selectedStore ?? SUPERMARKETS[0]);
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
            {t('Для цього інгредієнта немає перевіреної заміни, яка відповідає вашим алергіям і налаштуванням харчування.',
               'There is no verified substitute for this ingredient that fits your allergies and food preferences.')}
          </p>}
          {eligible.length > 0 && <p className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            {scope === 'menu' ? t('Заміна оновить цей прийом їжі та його продукти в списку покупок.', 'This changes the ingredients for this meal and its shopping requirements.')
              : t('Заміна діятиме для цього приготування.', 'This substitution applies to this cooking session.')}
          </p>}
          {scope === 'recipe' && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            {t('Також запам’ятати як типову заміну', 'Also remember as my default')}
          </label>}
          {required && eligible.map((rule) => {
            const amount = getSubstituteAmount(required, rule);
            const stock = getSubstituteStock(amount, pantryStockForAmount(pantryLots, rule.to, amount, pantryDay, usableStock[rule.to]));
            const status = {
              enough: t('У запасах достатньо', 'Enough in your pantry'),
              partial: t('У запасах є частина', 'Some in your pantry'),
              missing: t('У запасах немає', 'Missing from your pantry'),
              unknown: t('У запасах є, кількість невідома', 'In your pantry, amount unknown'),
              incompatible: t('У запасах є, одиниці не збігаються', 'In your pantry, units do not match'),
            }[stock.kind];
            const preview = applyRecipeSubstitutions(source, { ...choices, [index]: rule.id }, recipeRestrictions);
            const applied = selected === rule.id;
            return (
              <article key={rule.id} className="space-y-3 rounded-2xl border border-[#D2DDD4] p-3.5 dark:border-[#3A4B3E] sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <h3 className="font-serif text-lg font-semibold">{rule.name[language]}</h3>
                  <span className="font-semibold tabular-nums text-[#487253] dark:text-[#9AC9A6]">{formatIngredientAmount(amount, language)}</span>
                </div>
                <dl className="space-y-2 text-sm">
                  <div><dt className="font-semibold">{t('Як використати', 'How to use it')}</dt><dd>{rule.instructions[language]}</dd></div>
                  <div><dt className="font-semibold">{t('Смак і консистенція', 'Flavor and texture')}</dt><dd>{rule.effect[language]}</dd></div>
                  <div><dt className="sr-only">{t('Домашні запаси', 'Pantry stock')}</dt><dd className="font-medium text-[#487253] dark:text-[#9AC9A6]">
                    {status}{'amount' in stock && stock.amount && ` · ${formatIngredientAmount(stock.amount, language)}`}
                  </dd></div>
                  <div><dt className="font-semibold">{t('Орієнтовна вартість порції', 'Estimated cost per serving')}</dt><dd className="tabular-nums">{costLabel(estimateRecipeServingCost(preview, prices))}</dd></div>
                </dl>
                {recipeRestrictions.selectedAllergens.length > 0 && <p className="text-xs text-[#5C695F] dark:text-[#A9B8AC]">{t('Звірте склад і сліди алергенів на упаковці.', 'Check the package for ingredients and allergen traces.')}</p>}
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
