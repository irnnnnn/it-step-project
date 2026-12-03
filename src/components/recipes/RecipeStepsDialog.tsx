import { useMemo, useState } from 'react';
import { Check, Clock, Minus, Plus, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { localizeRecipe } from '@/src/data/translations';
import type { DemoRecipe } from '@/src/types/navigation';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Button } from '@/src/components/ui/button';
import { FoodImage } from '@/src/components/common/FoodImage';
import { GroceryReview } from '@/src/components/shopping/GroceryQuantities';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import { RecipeNoteField } from '@/src/components/recipes/RecipeNoteField';
import { calculateGroceries } from '@/src/lib/groceryRequirements';
import {
  calculateRecipeNutritionTotal,
  formatIngredientAmount,
  formatServings,
  scaleIngredientAmount,
  scaleStepMeasurements,
} from '@/src/lib/recipePortions';
import { cn } from '@/src/lib/utils';

interface RecipeStepsDialogProps {
  recipe: DemoRecipe | null;
  open: boolean;
  initialServings?: number;
  onOpenChange: (open: boolean) => void;
}

export function RecipeStepsDialog({
  recipe,
  open,
  initialServings,
  onOpenChange,
}: RecipeStepsDialogProps) {
  if (!recipe) {
    return null;
  }

  return (
    <RecipeDetails key={recipe.id} recipe={recipe} open={open} initialServings={initialServings} onOpenChange={onOpenChange} />
  );
}

function RecipeDetails({
  recipe,
  open,
  initialServings,
  onOpenChange,
}: RecipeStepsDialogProps & { recipe: DemoRecipe }) {
  const { language, t } = useSettings();
  const { pantryStock } = useCart();
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [servings, setServings] = useState(initialServings ?? recipe.baseServings);
  const { review } = useMemo(() => calculateGroceries([{ recipe, servings }], pantryStock), [recipe, servings, pantryStock]);
  const localized = localizeRecipe(recipe, language);
  const totalNutrition = calculateRecipeNutritionTotal(localized.nutrition, servings);
  const nutritionRows = [
    { key: 'kcal', label: t('Калорії', 'Calories'), unit: t('ккал', 'kcal') },
    { key: 'proteinG', label: t('Білки', 'Protein'), unit: t('г', 'g') },
    { key: 'fatG', label: t('Жири', 'Fat'), unit: t('г', 'g') },
    { key: 'carbsG', label: t('Вуглеводи', 'Carbs'), unit: t('г', 'g') },
  ] as const;
  const progressPct =
    localized.steps.length > 0
      ? Math.round((completedSteps.length / localized.steps.length) * 100)
      : 0;

  const toggleStep = (stepNumber: string) => {
    setCompletedSteps((prev) =>
      prev.includes(stepNumber)
        ? prev.filter((item) => item !== stepNumber)
        : [...prev, stepNumber]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="overflow-y-auto">
          <div className="grid grid-cols-1 gap-6 border-b border-[#E3EAE4] dark:border-[#2A372D] p-6 sm:grid-cols-12 sm:p-8">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="sm:col-span-5"
            >
              <FoodImage
                loading="eager"
                src={localized.imageSrc}
                alt={localized.imageAlt}
                aspectClassName="aspect-[4/3]"
              />
              {localized.credits?.photo && (
                <p className="mt-2 text-xs leading-relaxed text-[#5C695F] dark:text-[#A9B8AC]">
                  <a
                    href={localized.credits.photo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {t('Фото', 'Photo')}
                  </a>
                  {' · '}{localized.credits.photo.author}{' · '}
                  <a
                    href={localized.credits.photo.licenseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {localized.credits.photo.license}
                  </a>
                  {' · '}{t('зменшено для прев’ю', 'resized for preview')}
                </p>
              )}
              {localized.credits?.generatedImage && (
                <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                  {t('Ілюстрація, створена ШІ', 'AI-generated illustration')}
                </p>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col justify-center sm:col-span-7 sm:pr-8"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-semibold tracking-wider text-[#568362] dark:text-[#82B38E] uppercase">
                  {localized.category}
                </div>
                <FavoriteRecipeButton recipeId={recipe.id} title={localized.title} />
              </div>

              <DialogTitle className="mt-2">{localized.title}</DialogTitle>
              {recipe.methodLabel && (
                <p className="mt-2 text-sm font-semibold text-[#568362] dark:text-[#82B38E]">
                  {recipe.methodLabel[language]}
                </p>
              )}

              <DialogDescription className="mt-3 text-[15px]">
                {localized.shortDescription}
              </DialogDescription>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
                  <span>
                    {localized.cookingTimeMinutes} {t('хв', 'min')}
                  </span>
                </span>
              </div>

              {localized.waitingTimeMinutes && (
                <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                  + {new Intl.NumberFormat(language, {
                    style: 'unit',
                    unit: 'hour',
                    unitDisplay: 'short',
                  }).format(localized.waitingTimeMinutes / 60)} {t('очікування', 'waiting time')}
                </p>
              )}

              <div
                role="group"
                aria-label={t('Кількість порцій', 'Number of servings')}
                className="mt-4 flex w-fit items-center gap-1 rounded-xl border border-[#E3EAE4] dark:border-[#2A372D]"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Зменшити кількість порцій', 'Decrease servings')}
                  disabled={servings === 1}
                  onClick={() => setServings((count) => Math.max(1, count - 1))}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </Button>
                <output className="flex items-center gap-1.5 px-1 text-sm font-semibold tabular-nums">
                  <Users className="h-4 w-4 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
                  {formatServings(servings, language)}
                </output>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Збільшити кількість порцій', 'Increase servings')}
                  onClick={() => setServings((count) => count + 1)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>

              <table className="mt-4 w-full border-t border-[#E3EAE4] dark:border-[#2A372D] text-xs tabular-nums sm:text-sm">
                <caption className="sr-only">{t('Орієнтовна поживна цінність', 'Estimated nutrition')}</caption>
                <thead className="text-[#5C695F] dark:text-[#A9B8AC]">
                  <tr>
                    <td />
                    <th scope="col" className="py-2 pl-2 text-right font-medium">{t('На порцію', 'Per serving')}</th>
                    <th scope="col" className="py-2 pl-2 text-right font-medium">{t('На всю страву', 'Whole dish')}</th>
                  </tr>
                </thead>
                <tbody>
                  {nutritionRows.map(({ key, label, unit }) => (
                    <tr key={key}>
                      <th scope="row" className="py-1 text-left font-medium">{label}</th>
                      <td className="py-1 pl-2 text-right font-semibold">{localized.nutrition[key]} {unit}</td>
                      <td className="py-1 pl-2 text-right font-semibold">{totalNutrition[key]} {unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </motion.div>
          </div>

          <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <h3 className="font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                {t('Інгредієнти', 'Ingredients')}
              </h3>
              <ul className="mt-4 divide-y divide-[#E3EAE4] dark:divide-[#2A372D] rounded-2xl bg-[#EDF4EE]/65 dark:bg-[#202A22]/85 px-5 py-2">
                {localized.ingredients.map((item, index) => (
                  <li
                    key={`${index}-${item.name}`}
                    className="flex items-baseline justify-between gap-4 py-3 text-sm"
                  >
                    <span className="text-[#222B24] dark:text-[#F1F5F1]">
                      {item.name}
                      {item.note && (
                        <span className="mt-0.5 block text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                          {item.note}
                        </span>
                      )}
                    </span>
                    <span className="max-w-[45%] shrink-0 text-right font-medium tabular-nums text-[#568362] dark:text-[#82B38E]">
                      {formatIngredientAmount(
                        scaleIngredientAmount(item.amount, recipe.baseServings, servings),
                        language
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <GroceryReview needs={review} storeSelected={false} />
              </div>
              <details className="mt-4 rounded-xl border border-[#E3EAE4] p-3 dark:border-[#2A372D]">
                <summary className="cursor-pointer text-sm font-semibold">{t('Нотатки до рецепта', 'Recipe notes')}</summary>
                <div className="mt-3"><RecipeNoteField recipeId={recipe.id} /></div>
              </details>
            </motion.div>

            <div className="lg:col-span-7">
              <h3 className="font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]">
                {t('Покрокове приготування', 'Step-by-step instructions')}
              </h3>
              <ol className="mt-4 space-y-4">
                {localized.steps.map((step, index) => {
                  const isDone = completedSteps.includes(step.stepNumber);
                  return (
                    <motion.li
                      key={step.stepNumber}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.24,
                        delay: 0.08 + index * 0.04,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className={cn(
                        'rounded-2xl border border-[#E3EAE4] dark:border-[#2A372D] p-4 transition-all duration-200 hover:border-[#7DA988] dark:hover:border-[#639470]',
                        isDone
                          ? 'bg-[#EDF4EE]/60 dark:bg-[#202A22]'
                          : 'bg-[#FDFCFA] dark:bg-[#181F1A]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStep(step.stepNumber)}
                        aria-pressed={isDone}
                        className="flex w-full items-start gap-3.5 rounded-xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]"
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors',
                            isDone
                              ? 'step-check-pop border-[#568362] dark:border-[#639470] bg-[#568362] dark:bg-[#639470] text-white'
                              : 'border-[#C2D1C5] dark:border-[#3A4B3E] bg-[#EDF4EE] dark:bg-[#202A22] text-[#568362] dark:text-[#82B38E]'
                          )}
                        >
                          {isDone ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            step.stepNumber
                          )}
                        </span>

                        <div className="flex-1">
                          {step.title && (
                            <p className={cn('mb-1 font-serif text-base font-semibold', isDone && 'line-through')}>
                              {step.title}
                            </p>
                          )}
                          {step.minutes && (
                            <span className="mb-1 inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[#568362] dark:text-[#82B38E]">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              {step.minutes} {t('хв', 'min')}
                            </span>
                          )}
                          <p
                            className={cn(
                              'text-sm leading-relaxed transition-colors',
                              isDone
                                ? 'text-[#768479] dark:text-[#839387] line-through'
                                : 'text-[#5C695F] dark:text-[#A9B8AC]'
                            )}
                          >
                            {step.scaleMeasurements
                              ? scaleStepMeasurements(step.instruction, recipe.baseServings, servings, language)
                              : step.instruction}
                          </p>
                        </div>
                      </button>
                    </motion.li>
                  );
                })}
              </ol>
            </div>
          </div>
          {localized.credits?.recipe && (
            <p className="px-6 pb-6 text-xs text-[#5C695F] dark:text-[#A9B8AC] sm:px-8">
              {t('Адаптовано з', 'Adapted from')}{' '}
              <a href="https://theunitools.com/en/data" target="_blank" rel="noreferrer" className="underline">
                UniTools World Recipes
              </a>
              {' · '}
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" className="underline">
                CC BY-SA 4.0
              </a>
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-[#E3EAE4] dark:border-[#2A372D] bg-[#FDFCFA] dark:bg-[#181F1A] px-6 py-4 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-1 items-center gap-3">
              <span className="text-xs font-medium text-[#5C695F] dark:text-[#A9B8AC] tabular-nums shrink-0">
                {t('Виконано кроків', 'Steps completed')}: {completedSteps.length}{' '}
                {t('із', 'of')} {localized.steps.length}
              </span>
              <div className="hidden h-1.5 max-w-[160px] flex-1 overflow-hidden rounded-full bg-[#EDF4EE] dark:bg-[#202A22] sm:block">
                <div
                  className="h-full rounded-full bg-[#568362] dark:bg-[#639470] transition-all duration-300 ease-out"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              {t('Закрити', 'Close')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
