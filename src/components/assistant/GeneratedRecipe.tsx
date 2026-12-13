import { useState, type ReactNode } from 'react';
import { ChefHat, Clock, Minus, Plus, Users } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { getIngredient } from '@/src/data/ingredients';
import { KITCHEN_APPLIANCES, MAJOR_ALLERGENS } from '@/src/data/planner';
import { localizeAllergen, localizeAppliance } from '@/src/data/translations';
import { formatIngredientAmount, formatServings } from '@/src/lib/recipePortions';
import { cookingSafety, generatedAllergens, generatedNutrition, generatedServingSubstitutions, scaleGeneratedRecipe } from '@/src/lib/assistant/food';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import { readGenerated, type GeneratedRecipe } from '@/src/lib/assistant/contract';
import { Button } from '@/src/components/ui/button';

export function GeneratedRecipeCard({ recipe: original, onSave, onRemove, onOpenCookbook, restrictions, children }: { recipe: GeneratedRecipe;
  restrictions?: RecipeRestrictions; onSave?: (recipe: GeneratedRecipe) => Promise<boolean>; onRemove?: () => void;
  onOpenCookbook?: () => void; children?: ReactNode }) {
  const { language, t } = useSettings();
  const [saved, setSaved] = useState<boolean>();
  const [confirming, setConfirming] = useState(false);
  const [servings, setServings] = useState(original.servings);
  const recipe = scaleGeneratedRecipe(original, servings, language);
  const safety = cookingSafety(recipe, language);
  const nutrition = generatedNutrition(recipe);
  const allergens = generatedAllergens(recipe);
  const swaps = generatedServingSubstitutions(recipe, restrictions);
  return <article className="min-w-0 space-y-3 rounded-2xl border border-border bg-background p-4 [overflow-wrap:anywhere] sm:p-5">
    <p className="flex items-center gap-2 text-sm font-semibold text-primary"><ChefHat size={16} aria-hidden="true" />
      {t('Рецепт, створений ШІ', 'AI-generated recipe')}</p>
    <h3 className="font-serif text-2xl font-semibold">{recipe.title}</h3>
    <p className="text-sm text-muted-foreground">{recipe.description}</p>
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <div className="inline-flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" className="size-11" disabled={servings <= 1}
          aria-label={t('Зменшити кількість порцій', 'Decrease servings')}
          onClick={() => { setServings(servings - 1); setSaved(undefined); setConfirming(false); }}><Minus aria-hidden="true" /></Button>
        <span className="inline-flex items-center gap-1.5" aria-live="polite"><Users size={15} aria-hidden="true" />
          {formatServings(recipe.servings, language)}</span>
        <Button type="button" variant="outline" size="icon" className="size-11" disabled={servings >= 24}
          aria-label={t('Збільшити кількість порцій', 'Increase servings')}
          onClick={() => { setServings(servings + 1); setSaved(undefined); setConfirming(false); }}><Plus aria-hidden="true" /></Button>
      </div>
      <span className="inline-flex items-center gap-1.5"><Clock size={15} aria-hidden="true" />{recipe.minutes} {t('хв', 'min')}</span>
    </div>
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
      {!!safety.length && <div>
        <h4 className="font-semibold">{t('Безпечне приготування', 'Cooking safely')}</h4>
        <ul className="list-disc space-y-1 pl-5">{safety.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      </div>}
      {nutrition && <p>{t('Орієнтовно на порцію', 'Estimated per serving')} · {Math.round(nutrition.kcal)} {t('ккал', 'kcal')} · {[
        [t('Білки', 'Protein'), nutrition.proteinG], [t('Жири', 'Fat'), nutrition.fatG], [t('Вуглеводи', 'Carbs'), nutrition.carbsG],
      ].map(([key, value]) => key + ' ' + Number(value).toFixed(1) + ' ' + t('г', 'g')).join(' · ')}</p>}
      {swaps.length ? <div>
        <h4 className="font-semibold">{t('Заміни для подачі', 'Substitutions for serving')}</h4>
        <ul className="space-y-1">{swaps.map(({ rule, amount }) => <li key={rule.id}>
          {rule.name[language]} · {formatIngredientAmount(amount, language)}. {rule.instructions[language]}
        </li>)}</ul>
      </div>
        : <p>{t('Для цієї чернетки перевірені заміни поки відсутні.', 'This draft has no verified substitutions yet.')}</p>}
    </div>
    {onSave && saved !== true && <div className="flex flex-wrap gap-2">
      {confirming ? <>
        <Button onClick={async () => {
          setConfirming(false);
          try { setSaved(await onSave(readGenerated(recipe))); } catch { setSaved(false); }
        }}>
          {t('Підтвердити збереження', 'Confirm save')}
        </Button>
        <Button variant="ghost" onClick={() => setConfirming(false)}>{t('Скасувати', 'Cancel')}</Button>
      </> : <Button variant="outline" onClick={() => setConfirming(true)}>{t('Зберегти в кулінарну книгу', 'Save to cookbook')}</Button>}
    </div>}
    {saved !== undefined && <p role="status" className="text-sm">{saved ? t('Збережено на цьому пристрої.', 'Saved on this device.')
      : t('Не вдалося зберегти рецепт.', 'Could not save the recipe.')}</p>}
    {saved && onOpenCookbook && <Button variant="outline" onClick={onOpenCookbook}>
      {t('Відкрити кулінарну книгу', 'Open cookbook')}
    </Button>}
    {onRemove && <Button variant="ghost" onClick={onRemove}>{t('Видалити рецепт', 'Remove recipe')}</Button>}
    {children}
  </article>;
}
