import { useMemo } from 'react';
import { ArrowRight, CalendarDays, Heart, Refrigerator } from 'lucide-react';
import { usePersonalization, useAccountName } from '@/src/context/PersonalizationContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useCart } from '@/src/context/CartContext';
import { useCookbook } from '@/src/context/CookbookContext';
import { useSettings } from '@/src/context/SettingsContext';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { HOME_PANTRY_ITEMS, MEAL_OPTIONS } from '@/src/data/planner';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeMeal } from '@/src/data/translations';
import type { AppRoute, RecipeSummary } from '@/src/types/navigation';
import { FoodImage } from '@/src/components/common/FoodImage';
import { Button } from '@/src/components/ui/button';
import { accountRecipeRestrictions } from '@/src/lib/accountPlanning';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '@/src/lib/recipeCatalog';
import { applyRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import { getCookedMenuBatches } from '@/src/lib/inventoryTransactions';
import { menuDate } from '@/src/lib/menuWeeks';

const catalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
const ingredients = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));
const mealOrder = MEAL_OPTIONS.map(({ id }) => id);
const todayInKyiv = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Kyiv' });

export function PersonalHome({ onNavigate, onSelectRecipe }: {
  onNavigate: (route: AppRoute) => void;
  onSelectRecipe: (recipe: RecipeSummary) => void;
}) {
  const name = useAccountName();
  const { language, t } = useSettings();
  const { app, food, goals, recent } = usePersonalization();
  const { cookbook } = useCookbook();
  const { menuWeek, legacyMenuWeek, menuEntries, savedMenuWeeks, weeklyBudget, recipeRestrictions, recipeSubstitutions } = usePlanner();
  const { pantryStock, pantryDetails, selectedStore, shoppingFinance, planLoading, planUnavailable, menuConflictCount, cookingHistory } = useCart();
  const restrictions = useMemo(() => accountRecipeRestrictions(recipeRestrictions, food, true), [recipeRestrictions, food]);
  const suggestions = useMemo(() => {
    if (!app.recommendations) return [];
    const variants = PLANNER_RECIPES.map((recipe) => applyRecipeSubstitutions(recipe, recipeSubstitutions[recipe.id], restrictions));
    return filterRecipeCatalog(buildRecipeCatalog(variants, pantryStock, selectedStore ?? SUPERMARKETS[0]),
      DEFAULT_RECIPE_FILTERS, '', 'pantry', restrictions, food, goals.goal).entries.slice(0, 3).map(({ recipe }) => recipe);
  }, [app.recommendations, food, goals.goal, pantryStock, recipeSubstitutions, restrictions, selectedStore]);

  function compatibleRecipes(ids: readonly string[]) {
    const recipes = ids.flatMap((id) => {
      const recipe = catalog.get(id);
      return recipe ? [applyRecipeSubstitutions(recipe, recipeSubstitutions[id], restrictions)] : [];
    });
    const compatible = filterRecipeCatalog(buildRecipeCatalog(recipes, pantryStock, selectedStore ?? SUPERMARKETS[0]),
      DEFAULT_RECIPE_FILTERS, '', 'pantry', restrictions).entries;
    const byId = new Map(compatible.map(({ recipe }) => [recipe.id, recipe]));
    return ids.flatMap((id) => byId.get(id) ?? []).slice(0, 3);
  }

  const today = todayInKyiv.format(new Date());
  const ahead = new Date(today + 'T00:00:00Z');
  ahead.setUTCDate(ahead.getUTCDate() + 3);
  const upcomingDate = ahead.toISOString().slice(0, 10);
  const upcoming = Object.entries({ ...savedMenuWeeks, [menuWeek]: { entries: menuEntries } })
    .flatMap(([week, { entries }]) => {
      const cooked = getCookedMenuBatches(cookingHistory, week, legacyMenuWeek);
      return entries.flatMap((entry) => {
        const recipe = catalog.get(entry.recipeId);
        const day = menuDate(week, entry.day);
        return recipe && cooked.get(entry.id)?.recipeId !== entry.recipeId &&
          day.toISOString().slice(0, 10) >= today ? [{ day, entry, recipe }] : [];
      });
    }).sort((a, b) => a.day.getTime() - b.day.getTime() || mealOrder.indexOf(a.entry.meal) - mealOrder.indexOf(b.entry.meal))[0];
  const expiring = Object.entries(pantryDetails).flatMap(([id, details]) => {
    if (!details.expiresOn || details.expiresOn < today || details.expiresOn > upcomingDate ||
        (details.ingredientId && !Object.hasOwn(pantryStock, details.ingredientId))) return [];
    const item = ingredients.get(id);
    const label = details.name ?? (language === 'en' ? item?.labelEn ?? item?.label : item?.label);
    return label ? [{ id, label, expiry: details.expiresOn }] : [];
  }).sort((a, b) => a.expiry.localeCompare(b.expiry)).slice(0, 3);

  const { quote } = shoppingFinance;
  const budgetKnown = !planLoading && !planUnavailable && !menuConflictCount && ['verified', 'reference'].includes(quote.status);
  const budget = weeklyBudget - quote.amountUah;
  const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const card = 'rounded-2xl border border-border bg-card p-4';
  const recipeTitle = (recipe: RecipeSummary) => language === 'uk' ? recipe.title : recipe.english.title;
  const lists = [
    { title: t('Нещодавно переглянуті', 'Recently viewed'), recipes: compatibleRecipes(recent), route: '/recipes' },
    { title: t('Обрані рецепти', 'Saved recipes'), recipes: compatibleRecipes(cookbook.favoriteIds), route: '/cookbook' },
  ] as const;

  return <section className="mx-auto max-w-[1200px] space-y-5 px-4 py-7 sm:px-6 sm:py-9" aria-label={t('Персональний огляд', 'Personal overview')}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-serif text-2xl font-semibold sm:text-3xl">
        {name ? t(`Вітаємо, ${name}!`, `Welcome, ${name}!`) : t('Вітаємо у Смакоті!', 'Welcome to Smakota!')}
      </h2>
      <Button variant="ghost" onClick={() => onNavigate('/account')}>{t('Мій профіль', 'My profile')} <ArrowRight aria-hidden="true" /></Button>
    </div>
    {(upcoming || menuEntries.length > 0 || expiring.length > 0) && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {upcoming && <div className={card}>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarDays className="size-4 text-primary" aria-hidden="true" />
          {t('Найближча страва в плані', 'Next planned dish')}</h3>
        <button className="mt-2 text-left font-serif text-lg font-semibold hover:underline" onClick={() => onNavigate('/menu')}>
          {recipeTitle(upcoming.recipe)}</button>
        <p className="mt-1 text-sm text-muted-foreground">{date.format(upcoming.day)} · {
          localizeMeal(MEAL_OPTIONS.find(({ id }) => id === upcoming.entry.meal)!, language).label}</p>
      </div>}
      {menuEntries.length > 0 && <div className={card}>
        <h3 className="text-sm font-semibold">{t('Вибраний тиждень', 'Selected week')}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{date.format(menuDate(menuWeek))} · {menuEntries.length} {t('у меню', 'dishes planned')}</p>
        {budgetKnown && <p className="mt-2 text-sm">{budget < 0 ? t('Перевищення бюджету', 'Over budget') : t('Залишок бюджету', 'Budget remaining')}
          {' · '}{quote.status === 'reference' && '≈ '}{Math.abs(budget).toLocaleString(language, { style: 'currency', currency: 'UAH' })}</p>}
        <Button size="sm" variant="ghost" className="mt-1 px-0" onClick={() => onNavigate('/menu')}>{t('Відкрити меню', 'Open my menu')}</Button>
      </div>}
      {expiring.length > 0 && <div className={card}>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Refrigerator className="size-4 text-primary" aria-hidden="true" />
          {t('Використайте найближчими днями', 'Use in the next few days')}</h3>
        <ul className="mt-2 space-y-1 text-sm">{expiring.map(({ id, label, expiry }) => <li key={id} className="flex justify-between gap-2">
          <span>{label}</span><time dateTime={expiry} className="shrink-0 text-muted-foreground">{date.format(new Date(expiry + 'T00:00:00Z'))}</time>
        </li>)}</ul>
        <Button size="sm" variant="ghost" className="mt-1 px-0" onClick={() => onNavigate('/pantry')}>{t('Відкрити запаси', 'Open pantry')}</Button>
      </div>}
    </div>}
    {suggestions.length > 0 && <div>
      <h3 className="mb-2 font-serif text-xl font-semibold">{t('Рецепти з урахуванням ваших вподобань', 'Recipes for your preferences')}</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {suggestions.map((recipe) => <button type="button" key={recipe.id} onClick={() => onSelectRecipe(recipe)}
          className="group overflow-hidden rounded-2xl border border-border bg-card text-left focus-visible:outline-2 focus-visible:outline-primary">
          <FoodImage src={recipe.imageSrc} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" />
          <span className="block px-3 py-2.5 font-serif font-semibold group-hover:underline">{recipeTitle(recipe)}</span>
        </button>)}
      </div>
    </div>}
    {lists.some(({ recipes }) => recipes.length > 0) && <div className="grid gap-3 sm:grid-cols-2">
      {lists.filter(({ recipes }) => recipes.length > 0).map(({ title, recipes, route }) => <div key={route} className={card}>
        <h3 className="flex gap-2 text-sm font-semibold">{route === '/cookbook' && <Heart className="size-4 text-primary" aria-hidden="true" />}{title}</h3>
        <ul className="mt-1.5 space-y-1 text-sm">{recipes.map((recipe) => <li key={recipe.id}>
          <button type="button" className="min-h-8 text-left hover:underline" onClick={() => onSelectRecipe(recipe)}>{recipeTitle(recipe)}</button>
        </li>)}</ul>
        <Button size="sm" variant="ghost" className="mt-1 px-0" onClick={() => onNavigate(route)}>{route === '/cookbook'
          ? t('Відкрити кулінарну книгу', 'Open my cookbook') : t('Відкрити каталог', 'Open recipe catalog')}</Button>
      </div>)}
    </div>}
  </section>;
}
