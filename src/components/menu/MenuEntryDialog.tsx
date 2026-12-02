import { useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import { localizeMeal, localizeWeekDay } from '@/src/data/translations';
import type { MenuEntryDraft } from '@/src/lib/mealPlan';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import type { MealTypeId, WeekDayId } from '@/src/types/supermarket';

const labelClass = 'flex min-w-0 flex-col gap-1.5 text-sm font-semibold';
const controlClass = 'h-11 min-w-0 w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';

interface MenuEntryDialogProps {
  initial: MenuEntryDraft;
  recipes: readonly PlannerRecipe[];
  onSave: (draft: MenuEntryDraft) => void;
  onClose: () => void;
}

export function MenuEntryDialog({ initial, recipes, onSave, onClose }: MenuEntryDialogProps) {
  const { language, t } = useSettings();
  const [recipeId, setRecipeId] = useState(initial.recipeId);
  const [day, setDay] = useState<WeekDayId>(initial.day);
  const [meal, setMeal] = useState<MealTypeId>(initial.meal);
  const [servings, setServings] = useState(String(initial.servings));
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase().replaceAll('’', "'");
  const days = WEEK_DAYS.map((item) => localizeWeekDay(item, language));
  const meals = MEAL_OPTIONS.map((item) => localizeMeal(item, language));
  const recipeOptions = recipes.filter((recipe) => recipe.id === recipeId || query === '' ||
    [recipe.title, recipe.english.title].some((title) => title.toLowerCase().replaceAll('’', "'").includes(query)));
  const recipeTitle = (recipe: PlannerRecipe) => language === 'uk' ? recipe.title : recipe.english.title;
  recipeOptions.sort((a, b) => Number(b.meals.includes(meal)) - Number(a.meals.includes(meal)) ||
    recipeTitle(a).localeCompare(recipeTitle(b), language));
  const availableRecipe = recipes.some((recipe) => recipe.id === recipeId);
  const quantity = Number(servings);
  const valid = availableRecipe && Number.isSafeInteger(quantity) && quantity >= 1;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid) onSave({ id: initial.id, recipeId, day, meal, servings: quantity });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg">
        <form onSubmit={submit} className="space-y-5 overflow-y-auto p-5 sm:p-7">
          <div className="space-y-1.5 pr-10">
            <DialogTitle>{initial.id ? t('Змінити страву в меню', 'Edit planned dish') : t('Додати страву до меню', 'Add a dish to the menu')}</DialogTitle>
            <DialogDescription>{t('Оберіть рецепт, день, прийом їжі та кількість порцій.', 'Choose a recipe, day, meal and number of servings.')}</DialogDescription>
          </div>

          <div className="space-y-3">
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
              <select value={availableRecipe ? recipeId : ''} onChange={(event) => setRecipeId(event.target.value)} className={controlClass} required>
                <option value="" disabled>{t('Оберіть рецепт', 'Choose a recipe')}</option>
                {recipeOptions.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipeTitle(recipe)}</option>)}
              </select>
            </label>
            {recipeOptions.length === 0 && (
              <p role="status" className="text-sm text-[#5C695F] dark:text-[#A9B8AC]">
                {t('За цим запитом і поточними налаштуваннями рецептів немає.', 'No recipes match this search and your current settings.')}
              </p>
            )}
          </div>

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
              <input type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" inputMode="numeric" required
                value={servings} onChange={(event) => setServings(event.target.value)} className={controlClass} />
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E3EAE4] pt-4 dark:border-[#2A372D]">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>{t('Скасувати', 'Cancel')}</Button>
            <Button type="submit" size="sm" disabled={!valid}>
              {initial.id ? t('Зберегти зміни', 'Save changes') : t('Додати до меню', 'Add to menu')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
