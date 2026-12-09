import { useState } from 'react';
import { ChefHat, Clock, Users } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { getIngredient } from '@/src/data/ingredients';
import { KITCHEN_APPLIANCES, MAJOR_ALLERGENS } from '@/src/data/planner';
import { localizeAllergen, localizeAppliance } from '@/src/data/translations';
import { formatIngredientAmount, formatServings } from '@/src/lib/recipePortions';
import { generatedAllergens, generatedGarnishSwap, generatedNutrition } from '@/src/lib/assistant/food';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { GeneratedRecipe } from '@/src/lib/assistant/contract';
import { Button } from '@/src/components/ui/button';

export function GeneratedRecipeCard({ recipe, onSave, onRemove, restrictions }: { recipe: GeneratedRecipe; restrictions?: RecipeRestrictions;
  onSave?: () => Promise<boolean>; onRemove?: () => void }) {
  const { language, t } = useSettings();
  const [saved, setSaved] = useState<boolean>();
  const [confirming, setConfirming] = useState(false);
  const nutrition = generatedNutrition(recipe);
  const allergens = generatedAllergens(recipe);
  const swap = generatedGarnishSwap(recipe, restrictions);
  return <article className="min-w-0 space-y-3 rounded-2xl border border-border bg-background p-4 [overflow-wrap:anywhere] sm:p-5">
    <p className="flex items-center gap-2 text-sm font-semibold text-primary"><ChefHat size={16} aria-hidden="true" />
      {t('Рецепт, створений ШІ', 'AI-generated recipe')}</p>
    <h3 className="font-serif text-2xl font-semibold">{recipe.title}</h3>
    <p className="text-sm text-muted-foreground">{recipe.description}</p>
    <p className="flex flex-wrap gap-4 text-sm">
      <span className="inline-flex items-center gap-1.5"><Users size={15} aria-hidden="true" />{formatServings(recipe.servings, language)}</span>
      <span className="inline-flex items-center gap-1.5"><Clock size={15} aria-hidden="true" />{recipe.minutes} {t('хв', 'min')}</span>
    </p>
    {!!recipe.appliances.length && <p className="text-sm">{KITCHEN_APPLIANCES.filter(({ id }) => recipe.appliances.includes(id))
      .map((item) => localizeAppliance(item, language).name).join(', ')}</p>}
    <details className="border-t border-border">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">{t('Інгредієнти та кроки', 'Ingredients and steps')}</summary>
      <ul className="space-y-1 pb-3 text-sm">{recipe.ingredients.map(({ id, quantity, unit }) => {
        const item = getIngredient(id)!;
        return <li className="flex items-baseline justify-between gap-3" key={id}><span>{t(item.label, item.labelEn)}</span>
          <span className="shrink-0 tabular-nums">{formatIngredientAmount({ value: quantity, unit }, language)}</span></li>;
      })}</ul>
      <ol className="list-decimal space-y-2 border-t border-border py-3 pl-5 text-sm">
        {recipe.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
    </details>
    <div className="space-y-1 rounded-xl bg-secondary p-3 text-sm">
      {allergens.length > 0 && <p>{t('Можливі алергени', 'Possible allergens')} · {MAJOR_ALLERGENS
        .filter(({ id }) => allergens.includes(id)).map((item) => localizeAllergen(item, language).label).join(', ')}</p>}
      <p>{t('Перевір етикетки й умови підготовки продуктів.', 'Check labels and how the ingredients were prepared.')}</p>
      {nutrition && <p>{t('Орієнтовно на порцію', 'Estimated per serving')} · {Math.round(nutrition.kcal)} {t('ккал', 'kcal')} · {[
        [t('Білки', 'Protein'), nutrition.proteinG], [t('Жири', 'Fat'), nutrition.fatG], [t('Вуглеводи', 'Carbs'), nutrition.carbsG],
      ].map(([key, value]) => key + ' ' + Number(value).toFixed(1) + ' ' + t('г', 'g')).join(' · ')}</p>}
      {swap ? <p>{t('Заміна зелені для подачі', 'Garnish substitution')} · {t(swap.rule.name.uk, swap.rule.name.en)} · {
        formatIngredientAmount(swap.amount, language)}. {swap.rule.effect[language]}</p>
        : <p>{t('Для цієї чернетки перевірені заміни поки відсутні.', 'This draft has no verified substitutions yet.')}</p>}
    </div>
    {onSave && saved !== true && <div className="flex flex-wrap gap-2">
      {confirming ? <>
        <Button onClick={() => void onSave().then((ok) => { setSaved(ok); setConfirming(false); })}>
          {t('Підтвердити збереження', 'Confirm save')}
        </Button>
        <Button variant="ghost" onClick={() => setConfirming(false)}>{t('Скасувати', 'Cancel')}</Button>
      </> : <Button variant="outline" onClick={() => setConfirming(true)}>{t('Зберегти в кулінарну книгу', 'Save to cookbook')}</Button>}
    </div>}
    {saved !== undefined && <p role="status" className="text-sm">{saved ? t('Збережено на цьому пристрої.', 'Saved on this device.')
      : t('Не вдалося зберегти рецепт.', 'Could not save the recipe.')}</p>}
    {onRemove && <Button variant="ghost" onClick={onRemove}>{t('Видалити рецепт', 'Remove recipe')}</Button>}
  </article>;
}
