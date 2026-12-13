import { isServingCount, MAX_SERVINGS } from '@/src/lib/domainValidation';
import { useMemo, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import { localizeMeal, localizeWeekDay } from '@/src/data/translations';
import type { MenuEntryDraft } from '@/src/lib/mealPlan';
import type { MenuBudgetQuote } from '@/src/lib/menuBudget';
import { formatBudgetMoney, MenuBudgetStatus } from '@/src/components/menu/MenuBudgetStatus';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import type { MealTypeId, WeekDayId } from '@/src/types/supermarket';

const labelClass = 'flex min-w-0 flex-col gap-1.5 text-sm font-semibold';
const controlClass = 'h-11 min-w-0 w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';

interface MenuEntryDialogProps {
  initial: MenuEntryDraft;
  recipes: readonly PlannerRecipe[];
  fixedRecipe?: boolean;
  weeklyBudget: number;
  estimateChange: (recipe: PlannerRecipe, servings: number, draft: MenuEntryDraft) => MenuBudgetQuote;
  isValidPlacement?: (draft: MenuEntryDraft) => boolean;
  isSuggestedSwap?: (recipe: PlannerRecipe, meal: MealTypeId) => boolean;
  onSave: (draft: MenuEntryDraft) => boolean | Promise<boolean>;
  onClose: () => void;
}

export function MenuEntryDialog({ initial, recipes, fixedRecipe, weeklyBudget, estimateChange, isValidPlacement, isSuggestedSwap, onSave, onClose }: MenuEntryDialogProps) {
  const { language, t } = useSettings();
  const [recipeId, setRecipeId] = useState(initial.recipeId);
  const [day, setDay] = useState<WeekDayId>(initial.day);
  const [meal, setMeal] = useState<MealTypeId>(initial.meal);
  const [servings, setServings] = useState(String(initial.servings));
  const [search, setSearch] = useState('');
  const [confirmedChange, setConfirmedChange] = useState('');
  const [useLeftover, setUseLeftover] = useState(Boolean(initial.leftoverOf));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const query = search.trim().toLowerCase().replaceAll('’', "'");
  const days = WEEK_DAYS.map((item) => localizeWeekDay(item, language));
  const meals = MEAL_OPTIONS.map((item) => localizeMeal(item, language));
  const recipeOptions = recipes.filter((recipe) => recipe.id === recipeId || query === '' ||
    [recipe.title, recipe.english.title].some((title) => title.toLowerCase().replaceAll('’', "'").includes(query)));
  const recipeTitle = (recipe: PlannerRecipe) => language === 'uk' ? recipe.title : recipe.english.title;
  recipeOptions.sort((a, b) => Number(b.meals.includes(meal)) - Number(a.meals.includes(meal)) ||
    recipeTitle(a).localeCompare(recipeTitle(b), language));
  const chosenRecipe = recipes.find((recipe) => recipe.id === recipeId);
  const quantity = Number(servings);
  const validQuantity = isServingCount(quantity);
  const getDraft = (recipe: PlannerRecipe): MenuEntryDraft => ({
    id: initial.id, recipeId: recipe.id, day, meal, servings: quantity,
    pinned: initial.pinned, substitutions: recipe.ingredientVariant?.applied ?? {},
    ...(useLeftover && recipe.id === initial.recipeId && initial.leftoverOf ? { leftoverOf: initial.leftoverOf } : {}),
  });
  const draft = chosenRecipe && validQuantity ? getDraft(chosenRecipe) : undefined;
  const validPlacement = !draft || !isValidPlacement || isValidPlacement(draft);
  const quote = useMemo(() => chosenRecipe && draft && validPlacement ? estimateChange(chosenRecipe, quantity, draft) : undefined,
    [chosenRecipe, validQuantity, quantity, day, meal, useLeftover, estimateChange, validPlacement]);
  const alternatives = useMemo(() => {
    if (!initial.id || !validQuantity) return [];
    return recipes.filter((recipe) => recipe.id !== initial.recipeId && recipe.meals.includes(meal) &&
      (!isSuggestedSwap || isSuggestedSwap(recipe, meal)))
      .map((recipe) => ({ recipe, quote: estimateChange(recipe, quantity, getDraft(recipe)) }))
      .filter(({ quote }) => !quote.unresolved && !quote.conflicts && quote.amountUah <= weeklyBudget)
      .sort((a, b) => a.quote.amountUah - b.quote.amountUah).slice(0, 3);
  }, [recipes, initial.id, initial.recipeId, meal, day, validQuantity, quantity, estimateChange, weeklyBudget, isSuggestedSwap]);
  const changesCost = !initial.id || recipeId !== initial.recipeId || quantity !== initial.servings ||
    day !== initial.day || meal !== initial.meal || Boolean(draft?.leftoverOf) !== Boolean(initial.leftoverOf);
  const needsConfirmation = quote && changesCost && (quote.unresolved > 0 || Boolean(quote.conflicts) || quote.amountUah > weeklyBudget);
  const changeKey = `${recipeId}/${day}/${meal}/${useLeftover}/${quantity}/${quote?.amountUah}/${quote?.unresolved}/${quote?.conflicts}/${weeklyBudget}`;
  const valid = Boolean(draft && validPlacement && (!needsConfirmation || changeKey === confirmedChange));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || !draft || saving) return;
    setSaving(true);
    setSaveError(false);
    try { setSaveError(!await onSave(draft)); }
    finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-w-lg">
        <form onSubmit={(event) => { void submit(event); }} className="space-y-5 overflow-y-auto p-5 sm:p-7">
          <div className="space-y-1.5 pr-10">
            <DialogTitle>{initial.id ? t('Змінити страву в меню', 'Edit planned dish') : t('Додати страву до меню', 'Add a dish to the menu')}</DialogTitle>
            <DialogDescription>{fixedRecipe && chosenRecipe ? recipeTitle(chosenRecipe)
              : t('Оберіть рецепт, день, прийом їжі та кількість порцій.', 'Choose a recipe, day, meal and number of servings.')}</DialogDescription>
          </div>

          {!fixedRecipe && <div className="space-y-3">
            <label className={labelClass}>
              {t('Пошук рецепта', 'Find a recipe')}
              <span className="relative">
                <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('Назва страви', 'Dish name')} className={`${controlClass} pl-9`} />
              </span>
            </label>
            <label className={labelClass}>
              {t('Рецепт', 'Recipe')}
              <select value={chosenRecipe ? recipeId : ''} onChange={(event) => setRecipeId(event.target.value)} className={controlClass} required>
                <option value="" disabled>{t('Оберіть рецепт', 'Choose a recipe')}</option>
                {recipeOptions.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipeTitle(recipe)}</option>)}
              </select>
            </label>
            {recipeOptions.length === 0 && (
              <p role="status" className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {t('За цим запитом і поточними налаштуваннями рецептів немає.', 'No recipes match this search and your current settings.')}
              </p>
            )}
          </div>}

          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>
              {t('День', 'Day')}
              <select value={day} onChange={(event) => setDay(event.target.value as WeekDayId)} className={controlClass}>
                {days.map((item) => <option key={item.id} value={item.id}>{item.fullLabel}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Прийом їжі', 'Meal')}
              <select value={meal} onChange={(event) => setMeal(event.target.value as MealTypeId)} className={controlClass}>
                {meals.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              {t('Кількість порцій', 'Servings')}
              <input type="number" min="1" max={MAX_SERVINGS} step="1" inputMode="numeric" required
                value={servings} onChange={(event) => setServings(event.target.value)} className={controlClass} />
            </label>
          </div>
          {initial.leftoverOf && recipeId === initial.recipeId && <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[#568362]" checked={useLeftover}
              onChange={(event) => setUseLeftover(event.target.checked)} />
            {t('Використати готові порції з тієї самої партії', 'Use cooked servings from the same batch')}
          </label>}
          {!validPlacement && <p role="alert" className="text-sm text-[#8E4234] dark:text-[#F0A698]">
            {t('Перевірте рецепт, день приготування та кількість порцій у пов’язаній партії. Готові порції можна запланувати на один із двох наступних днів.',
              'Check the recipe, cooking day and serving count for the linked batch. Cooked servings can be scheduled on one of the next two days.')}
          </p>}
          {alternatives.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">{t('Заміни в межах бюджету', 'Swaps within budget')}</p>
              <div className="space-y-1.5">
                {alternatives.map(({ recipe, quote }) => (
                  <button key={recipe.id} type="button" onClick={() => { setRecipeId(recipe.id); setSearch(''); }}
                    className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-2 rounded-lg border border-[#D2DDD4] px-2.5 py-1.5 text-left text-sm hover:bg-[#EDF4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:hover:bg-[#202A22]">
                    <span>{recipeTitle(recipe)}</span>
                    <span className="shrink-0 text-xs tabular-nums">≈ {formatBudgetMoney(quote.amountUah, language)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {quote && <MenuBudgetStatus quote={quote} budget={weeklyBudget} heading={t('Оцінка після зміни', 'Estimate after this change')} />}
          {needsConfirmation && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#568362]" checked={confirmedChange === changeKey}
                onChange={(event) => setConfirmedChange(event.target.checked ? changeKey : '')} />
              {quote.amountUah > weeklyBudget
                ? t('Погоджуюся з перевищенням бюджету', 'I accept the budget overrun')
                : t('Погоджуюся з неповною оцінкою вартості', 'I accept the incomplete cost estimate')}
            </label>
          )}

          {saveError && <p role="alert" className="text-sm text-destructive">{t('Страву не збережено. Повторіть спробу.', 'Could not save the dish. Try again.')}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E3EAE4] pt-4 dark:border-[#2A372D]">
            <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={onClose}>{t('Скасувати', 'Cancel')}</Button>
            <Button type="submit" size="sm" disabled={!valid || saving}>
              {initial.id ? t('Зберегти зміни', 'Save changes') : t('Додати до меню', 'Add to menu')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
