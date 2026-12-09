import { getIngredient, INGREDIENTS } from '@/src/data/ingredients';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { getCompatibleRecipe, type RecipeRestrictions } from '@/src/lib/recipeMatching';
import { getRecipeSearchIndex, ingredientSearchNames, prepareRecipeSearch } from '@/src/lib/recipeSearch';
import { getSubstitutionRules, isSubstitutionCompatible } from '@/src/lib/recipeSubstitutions';
import { readRestrictions, type GeneratedRecipe, type Intent } from './contract';
import { ingredientSubstitutionRules } from '@/src/data/ingredientSubstitutionRules';

export const assistantCatalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
export const emptyRestrictions = readRestrictions(undefined);
export const commonIngredients = ['water', 'potato', 'carrot', 'onion', 'garlic', 'cabbage', 'beetroot', 'tomato', 'cucumber',
  'zucchini', 'rice', 'buckwheat', 'oats', 'pasta', 'lentils', 'beans', 'butter', 'oil',
  'flour', 'parsley', 'dill', 'salt', 'black_pepper', 'apples', 'lemon'].filter((id) => getIngredient(id));

export function mergeRestrictions(base: RecipeRestrictions, extra: RecipeRestrictions): RecipeRestrictions {
  const intersection = base.selectedAppliances && extra.selectedAppliances
    ? base.selectedAppliances.filter((id) => extra.selectedAppliances!.includes(id))
    : base.selectedAppliances ?? extra.selectedAppliances;
  return {
    selectedAllergens: [...new Set([...base.selectedAllergens, ...extra.selectedAllergens])],
    selectedDislikes: [...new Set([...base.selectedDislikes, ...extra.selectedDislikes])],
    avoidedIngredients: [...new Set([...(base.avoidedIngredients ?? []), ...(extra.avoidedIngredients ?? [])])],
    selectedAppliances: intersection,
    selectedDiet: base.selectedDiet !== 'no_limits' ? base.selectedDiet : extra.selectedDiet,
    accountDiet: base.accountDiet ?? (base.selectedDiet === 'no_limits' || extra.selectedDiet === 'no_limits' ? extra.accountDiet : extra.selectedDiet),
  };
}

export function compatible(recipe: PlannerRecipe, ...restrictions: RecipeRestrictions[]) {
  let selected = recipe;
  for (const filters of restrictions) {
    const next = getCompatibleRecipe(selected, filters);
    if (!next || (filters.selectedAllergens.length && next.ingredients.some(({ ingredientId, pantryId }) => !getIngredient(ingredientId ?? pantryId)))) return null;
    selected = next;
  }
  return selected;
}

export function inferIntent(message: string): Intent {
  if (/(замін|заміщ|substitut|replac|instead of)/iu.test(message)) return 'substitute';
  if (/(меню|на тиждень|meal plan|\bmenu\b|for \d+ days)/iu.test(message)) return 'plan';
  if (/(кошик|покуп|супермаркет|shopping|grocer|basket|checkout)/iu.test(message)) return 'shopping';
  return 'ideas';
}

export function explicitRestrictions(message: string): RecipeRestrictions {
  const exclusions = [...message.toLowerCase().matchAll(/(?:без\s+|without\s+|\bno\s+|allerg(?:ic to|y to)\s+|алергія на\s+)([^.!?;\n]+)/giu)]
    .map(([, value]) => prepareRecipeSearch(value).phrase).join(' ');
  const blocked = exclusions ? INGREDIENTS.filter(({ id }) => ingredientSearchNames(id).some((name) => {
    const term = prepareRecipeSearch(name).phrase;
    return term.length >= 3 && (' ' + exclusions + ' ').includes(' ' + term + ' ');
  })).map(({ id }) => id).slice(0, 60) : [];
  const byText = [
    ['dairy', /dairy|milk|молочн|молок/iu], ['eggs', /\beggs?\b|яєц|яйц/iu],
    ['gluten', /gluten|глютен/iu], ['peanuts', /peanuts?|арахіс/iu], ['tree_nuts', /tree nuts|горіх/iu],
    ['fish', /\bfish\b|риб/iu], ['shellfish', /shellfish|shrimp|кревет|молюск/iu], ['soy', /\bsoy\b|со(я|єв)/iu],
    ['sesame', /sesame|кунжут/iu], ['mustard', /mustard|гірчиц/iu], ['celery', /celery|селер/iu], ['honey', /honey|мед(у|ом)?\b/iu],
  ] as const;
  return readRestrictions({
    selectedAllergens: byText.filter(([, pattern]) => pattern.test(exclusions)).map(([id]) => id),
    selectedDislikes: /mushroom|гриб/iu.test(exclusions) ? ['mushrooms'] : [],
    avoidedIngredients: blocked,
    selectedDiet: /\bvegan\b|веган/iu.test(message) ? 'vegan' : /vegetarian|вегетаріан/iu.test(message) ? 'vegetarian' : 'no_limits',
  });
}

export function findNamedRecipe(message: string) {
  const phrase = ' ' + prepareRecipeSearch(message).phrase + ' ';
  return PLANNER_RECIPES.find((recipe) => getRecipeSearchIndex(recipe).titles.some((title) =>
    title.length > 3 && phrase.includes(' ' + title + ' ')));
}

const filler = new Set('the an and for what cook today with using from can you i me a recipe recipes make show need want have мені мені як що можна з зі із для хочу приготувати рецепт рецепти покажи сьогодні по будь ласка є моїх продуктів холодильнику та'.split(' '));

export function rankAssistantCandidates(message: string, score: (recipe: PlannerRecipe) => number | null, limit = 8) {
  const tokens = prepareRecipeSearch(message).terms.filter((word) => word.length > 2 && !filler.has(word)).slice(0, 16);
  return PLANNER_RECIPES.flatMap((recipe) => {
    const rating = score(recipe);
    if (rating === null) return [];
    const { titles, text } = getRecipeSearchIndex(recipe);
    const relevance = tokens.reduce((sum, token) => sum + (titles.some((title) => title.includes(token)) ? 9 : text.includes(token) ? 2 : 0), 0);
    return [{ id: recipe.id, rating: rating + relevance * 3 }];
  }).sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id)).slice(0, limit).map(({ id }) => id);
}

export function verifiedSubstitutions(recipe: PlannerRecipe, restrictions: RecipeRestrictions) {
  return recipe.ingredients.flatMap((_, index) => getSubstitutionRules(recipe, index).flatMap((rule) =>
    isSubstitutionCompatible(recipe, rule, restrictions) && !restrictions.avoidedIngredients?.includes(rule.to)
      ? [{ index, rule }] : []));
}

export function generatedAllergens(recipe: GeneratedRecipe) {
  return [...new Set(recipe.ingredients.flatMap(({ id }) => getIngredient(id)?.allergens ?? []))];
}

export function acceptsGenerated(recipe: GeneratedRecipe, restrictions: RecipeRestrictions) {
  return restrictions.selectedDiet === 'no_limits' && (!restrictions.accountDiet || restrictions.accountDiet === 'no_limits') &&
    restrictions.selectedDislikes.length === 0 && !generatedAllergens(recipe).some((allergen) => restrictions.selectedAllergens.includes(allergen)) &&
    !recipe.ingredients.some(({ id }) => restrictions.avoidedIngredients?.includes(id)) &&
    (!restrictions.selectedAppliances || recipe.appliances.every((item) => restrictions.selectedAppliances!.includes(item)));
}

export function generatedNutrition(recipe: GeneratedRecipe) {
  if (recipe.ingredients.some(({ id, unit }) => unit !== 'g' || !getIngredient(id)?.nutritionPer100g)) return null;
  const keys = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;
  return Object.fromEntries(keys.map((key) => [key, recipe.ingredients.reduce((sum, item) =>
    sum + getIngredient(item.id)!.nutritionPer100g![key] * item.quantity / 100 / recipe.servings, 0)]));
}

export function generatedGarnishSwap(recipe: GeneratedRecipe, restrictions = emptyRestrictions) {
  const dill = recipe.ingredients.find(({ id, unit }) => id === 'dill' && unit === 'g');
  const garnish = recipe.steps.at(-1) ?? '';
  if (!dill || recipe.ingredients.some(({ id }) => id === 'parsley') || restrictions.avoidedIngredients?.includes('parsley') ||
      !/(?:dill|кр[іо]п)/iu.test(garnish) || !/(?:garnish|before serving|посип|перед подач|прикрас)/iu.test(garnish)) return null;
  const rule = ingredientSubstitutionRules.find(({ id }) => id === 'fresh-parsley')!;
  return { rule, amount: { value: dill.quantity, unit: dill.unit } };
}
