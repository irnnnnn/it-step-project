import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, CookingPot, Minus, Plus, RefreshCw, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useSettings } from '@/src/context/SettingsContext';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeRecipe } from '@/src/data/translations';
import type { DemoRecipe, RecipeStep } from '@/src/types/navigation';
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
import { CookingMode } from '@/src/components/recipes/CookingMode';
import { RecipeIngredientList } from '@/src/components/recipes/RecipeIngredientList';
import { CookingRecordForm } from '@/src/components/recipes/CookingRecordForm';
import { IngredientSubstitutionDialog } from '@/src/components/recipes/IngredientSubstitutionDialog';
import { ScheduleSubstitutedRecipe } from '@/src/components/menu/ScheduleSubstitutedRecipe';
import { calculateGroceries } from '@/src/lib/groceryRequirements';
import { getCompatibleRecipe } from '@/src/lib/recipeMatching';
import { estimateRecipeServingCost, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { applyRecipeSubstitutions, getSubstitutionRules, substitutionsByRecipe } from '@/src/lib/recipeSubstitutions';
import { cookingAttemptId, createCookingSession, getStepTimerPresets, loadCookingSession, saveCookingSession } from '@/src/lib/cookingSession';
import { newInventoryId, type CookedDish } from '@/src/lib/inventoryTransactions';
import {
  calculateRecipeNutritionTotal,
  formatServings,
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
    <RecipeDetails key={`${recipe.id}:${recipe.methodLabel?.en ?? ''}`} recipe={recipe} open={open} initialServings={initialServings} onOpenChange={onOpenChange} />
  );
}

function RecipeDetails({
  recipe: inputRecipe,
  open,
  initialServings,
  onOpenChange,
}: RecipeStepsDialogProps & { recipe: DemoRecipe }) {
  const { language, t } = useSettings();
  const { pantryStock, cookingHistory, selectedStore } = useCart();
  const { recipeRestrictions, recipeSubstitutions, menuEntries } = usePlanner();
  const source = inputRecipe.ingredientVariant?.source ?? inputRecipe;
  const choices = recipeSubstitutions[source.id];
  const recipe = useMemo(() => applyRecipeSubstitutions(source, choices, recipeRestrictions), [source, choices, recipeRestrictions]);
  const [substitutionIndex, setSubstitutionIndex] = useState<number | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [session, setSession] = useState(() => loadCookingSession(recipe));
  const [cooking, setCooking] = useState(false);
  const [recordAttempt, setRecordAttempt] = useState<string | null>(null);
  const [servings, setServings] = useState(initialServings ?? recipe.baseServings);
  const [servingsEdited, setServingsEdited] = useState(false);
  const startButton = useRef<HTMLButtonElement>(null);
  const completedSteps = session.completed;
  const attemptId = cookingAttemptId(recipe, session);
  const recorded = cookingHistory.some(({ id }) => id === attemptId);
  const presets = useMemo(() => Object.fromEntries(recipe.steps.map((step) => [step.stepNumber, getStepTimerPresets(step)])), [recipe.steps]);
  const { review } = useMemo(() => calculateGroceries([{ recipe, servings }], pantryStock), [recipe, servings, pantryStock]);
  const localized = localizeRecipe(recipe, language);
  const totalNutrition = calculateRecipeNutritionTotal(localized.nutrition, servings);
  const planned = menuEntries.some(({ recipeId }) => recipeId === recipe.id);
  const scheduledRecipe = !planned && recipe.ingredientVariant && 'meals' in recipe
    ? getCompatibleRecipe(recipe as PlannerRecipe, recipeRestrictions) : null;
  const estimate = recipe.ingredientVariant ? estimateRecipeServingCost(recipe, getRecipePriceIndex(selectedStore ?? SUPERMARKETS[0])) : null;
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

  useEffect(() => {
    saveCookingSession(recipe, session);
  }, [recipe, session]);

  function toggleStep(stepNumber: string) {
    setSession((previous) => previous.completed.includes(stepNumber)
      ? { ...previous, finished: false, completed: previous.completed.filter((item) => item !== stepNumber) }
      : { ...previous, completed: [...previous.completed, stepNumber] });
  }

  function formatInstruction(step: RecipeStep, quantity: number) {
    return step.scaleMeasurements ? scaleStepMeasurements(step.instruction, recipe.baseServings, quantity, language) : step.instruction;
  }

  function startCooking() {
    const newAttempt = session.finished || recorded;
    const nextId = newAttempt ? newInventoryId() : undefined;
    const quantity = !newAttempt && !servingsEdited ? session.servings ?? servings : servings;
    setServings(quantity);
    const firstIncomplete = recipe.steps.findIndex(({ stepNumber }) => !completedSteps.includes(stepNumber));
    setSession((previous) => newAttempt ? { ...createCookingSession(quantity), attemptId: nextId } : {
      ...previous,
      servings: quantity,
      index: previous.servings === null ? Math.max(0, firstIncomplete) : previous.index,
    });
    setCooking(true);
  }

  function finishRecording(dish: CookedDish) {
    setServings(dish.servings);
    setSession((previous) => ({
      ...(dish.id === attemptId ? previous : createCookingSession()),
      attemptId: dish.id, servings: dish.servings, finished: true, index: recipe.steps.length - 1,
      completed: recipe.steps.map(({ stepNumber }) => stepNumber),
    }));
    setRecordAttempt(null);
  }

  function persistNewAttempt() {
    if (!recordAttempt || recordAttempt === attemptId) return;
    const pending = { ...createCookingSession(), attemptId: recordAttempt };
    saveCookingSession(recipe, pending);
    setSession(pending);
  }

  return (<>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cooking || recordAttempt ? 'h-[min(44rem,90dvh)] max-w-2xl max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-none' : undefined}>
        {recordAttempt ? (
          <CookingRecordForm recipe={localized} attemptId={recordAttempt}
            initialServings={recordAttempt === attemptId && !servingsEdited ? session.servings ?? servings : servings}
            onConfirm={persistNewAttempt} onSave={finishRecording} onCancel={() => setRecordAttempt(null)} />
        ) : cooking ? (
          <CookingMode recipe={localized} presets={presets} session={session} setSession={setSession} formatInstruction={formatInstruction}
            recorded={recorded} onRecord={() => setRecordAttempt(attemptId)}
            onBack={() => {
              setCooking(false);
              window.requestAnimationFrame(() => startButton.current?.focus());
            }} />
        ) : <>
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

              {localized.steps.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button ref={startButton} type="button" onClick={startCooking}>
                  <CookingPot className="size-4" aria-hidden="true" />
                  {session.finished || recorded ? t('Готувати знову', 'Cook again')
                    : session.servings !== null ? t('Продовжити готувати', 'Resume cooking') : t('Почати готувати', 'Start cooking')}
                </Button>
                {!session.finished && !recorded && session.servings !== null && <span className="text-xs tabular-nums text-[#5C695F] dark:text-[#A9B8AC]">
                  {t(`Крок ${session.index + 1} із ${localized.steps.length}`, `Step ${session.index + 1} of ${localized.steps.length}`)}
                  {' · '}{formatServings(servingsEdited ? servings : session.servings, language)}
                </span>}
                <Button type="button" variant="outline" onClick={() => setRecordAttempt(recorded ? newInventoryId() : attemptId)}>
                  <Check className="size-4" aria-hidden="true" />
                  {recorded ? t('Записати нове приготування', 'Log another cooking') : t('Позначити приготованим', 'Mark as cooked')}
                </Button>
                {recorded && <span className="text-xs font-medium text-[#487253] dark:text-[#9AC9A6]">{t('Приготовано', 'Cooked')}</span>}
              </div>}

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
                  onClick={() => { setServings((count) => Math.max(1, count - 1)); setServingsEdited(true); }}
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
                  onClick={() => { setServings((count) => count + 1); setServingsEdited(true); }}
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
                      <td className="py-1 pl-2 text-right font-semibold">{localized.nutrition[key].toLocaleString(language, { maximumFractionDigits: 1 })} {unit}</td>
                      <td className="py-1 pl-2 text-right font-semibold">{totalNutrition[key].toLocaleString(language, { maximumFractionDigits: 1, useGrouping: false })} {unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recipe.ingredientVariant && <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {recipe.ingredientVariant.nutrition === 'partial'
                  ? t('Для частини замін бракує даних КБЖУ.', 'Nutrition data is incomplete for some substitutions.')
                  : t('КБЖУ з урахуванням замін. Значення орієнтовні.', 'Estimated nutrition includes your substitutions.')}
              </p>}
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
              <RecipeIngredientList ingredients={localized.ingredients} baseServings={recipe.baseServings} servings={servings} className="mt-4"
                renderAction={(index) => getSubstitutionRules(source, index).length > 0 ? (
                  <Button type="button" variant="ghost" size="sm" className="mt-1 min-h-10 px-0 text-xs text-[#487253] dark:text-[#9AC9A6]"
                    aria-label={t(`Чим замінити? · ${localized.ingredients[index].name}`, `What can I substitute? · ${localized.ingredients[index].name}`)}
                    onClick={() => setSubstitutionIndex(index)}>
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    {recipe.ingredientVariant?.applied[index] ? t('Заміна застосована', 'Substitution applied') : t('Чим замінити?', 'What can I substitute?')}
                  </Button>
                ) : null} />
              {!substitutionsByRecipe.has(recipe.id) && <p className="mt-2 text-xs text-[#5C695F] dark:text-[#A9B8AC]">
                {t('Для цього рецепта поки немає перевірених замін.', 'There are currently no verified substitutions for this recipe.')}
              </p>}
              {estimate && <div className="mt-3 space-y-2 text-sm">
                <p>{t('Орієнтовна вартість порції', 'Estimated cost per serving')} · {estimate.unpriced && !estimate.amountUah ? t('Потрібно уточнити', 'Estimate incomplete')
                  : `${estimate.unpriced ? t('від', 'from') : '≈'} ${estimate.amountUah.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('₴', 'UAH')}`}</p>
                {planned && <p role="status" className="text-xs text-[#487253] dark:text-[#9AC9A6]">{t('Список покупок враховує заміни.', 'Your shopping list includes these substitutions.')}</p>}
                {scheduledRecipe && <Button type="button" variant="outline" size="sm" onClick={() => setScheduleOpen(true)}>
                  {t('Додати до меню', 'Add to menu')}
                </Button>}
              </div>}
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
                            {formatInstruction(step, servings)}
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
        </>}
      </DialogContent>
    </Dialog>
    {substitutionIndex !== null && <IngredientSubstitutionDialog source={source} index={substitutionIndex} servings={servings} onClose={() => setSubstitutionIndex(null)} />}
    {scheduleOpen && scheduledRecipe && <ScheduleSubstitutedRecipe recipe={scheduledRecipe} servings={servings} onClose={() => setScheduleOpen(false)} onSave={() => setScheduleOpen(false)} />}
  </>);
}
