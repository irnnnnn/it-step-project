import { getIngredient, INGREDIENTS } from '@/src/data/ingredients';
import { PLANNER_RECIPES, type PlannerRecipe } from '@/src/data/plannerRecipes';
import { getCompatibleRecipe, type RecipeRestrictions } from '@/src/lib/recipeMatching';
import { getRecipeSearchIndex, ingredientSearchNames, prepareRecipeSearch } from '@/src/lib/recipeSearch';
import { getSubstituteAmount, getSubstitutionRules, isSubstitutionCompatible } from '@/src/lib/recipeSubstitutions';
import { readRestrictions, type GeneratedRecipe, type Intent } from './contract';
import { ingredientSubstitutionRules } from '@/src/data/ingredientSubstitutionRules';
import { asksForNewRecipe, asksForOnlyIngredients, asksToScale, proteinGroups, readPlanFromMessage, requestedIngredients } from './query';
import { scaleIngredientAmount, scaleStepMeasurements } from '@/src/lib/recipePortions';

export const assistantCatalog = new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe]));
export const emptyRestrictions = readRestrictions(undefined);
export const commonIngredients = ['water', 'potato', 'carrot', 'onion', 'garlic', 'cabbage', 'beetroot', 'tomato', 'cucumber',
  'zucchini', 'rice', 'buckwheat', 'oats', 'pasta', 'lentils', 'beans', 'butter', 'oil',
  'flour', 'parsley', 'dill', 'salt', 'black_pepper', 'apples', 'lemon',
  'chicken_fillet', 'chicken_thigh', 'sour_cream', 'eggs', 'mushrooms', 'yogurt'].filter((id) => getIngredient(id));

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
  const plan = readPlanFromMessage(message);
  if (/(?:замін|замещ|замен|заміщ|substitut|replac|instead of)/iu.test(message)) return 'substitute';
  if (/(?:меню|на тиждень|на неделю|meal plan|\bmenu\b)/iu.test(message) || (plan.days && plan.meals.length)) return 'plan';
  if (/(?:кошик|список покуп|корзин|супермаркет|shopping|grocer|basket|checkout)/iu.test(message)) return 'shopping';
  if (/^how can i (?:cook|make).*\bwith\b/iu.test(message.trim())) return 'ideas';
  if (asksToScale(message) || /^(?:як|как|чому|почему|що таке|что такое|how|why|what is)(?![\p{L}])/iu.test(message.trim()) &&
      !asksForNewRecipe(message)) return 'recipe';
  return 'ideas';
}

export function explicitRestrictions(message: string): RecipeRestrictions {
  const exclusions = [...message.toLowerCase().matchAll(/(?:без\s+|without\s+|\bno\s+|allerg(?:ic to|y to)\s+|алергія на\s+)([^.!?;\n]+)/giu)]
    .map(([, value]) => prepareRecipeSearch(value).phrase).join(' ');
  const recognized = requestedIngredients(exclusions).flat();
  const blocked = exclusions ? [...new Set([...recognized, ...INGREDIENTS.filter(({ id }) => ingredientSearchNames(id).some((name) => {
    const term = prepareRecipeSearch(name).phrase;
    return term.length >= 3 && (' ' + exclusions + ' ').includes(' ' + term + ' ');
  })).map(({ id }) => id)])].slice(0, 60) : [];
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
  const named = PLANNER_RECIPES.flatMap((recipe) => {
    const match = getRecipeSearchIndex(recipe).titles.find((title) => title.length > 3 && phrase.includes(' ' + title + ' '));
    return match ? [{ recipe, length: match.length }] : [];
  }).sort((a, b) => b.length - a.length)[0]?.recipe;
  return named ?? (/ (?:борщ|борща|borscht|borsch|borshch) /u.test(phrase) ? assistantCatalog.get('ukrainian-borscht') : undefined);
}

const filler = new Set('the an and for what cook today with using from can you i me a recipe recipes make show need want have мені мені як що можна з зі із для хочу приготувати рецепт рецепти покажи сьогодні по будь ласка є моїх продуктів холодильнику та'.split(' '));

const staples = new Set(['water', 'salt', 'black_pepper', 'oil']);

export function rankAssistantCandidates(message: string, score: (recipe: PlannerRecipe) => number | null, limit = 8,
  stocked: readonly string[] = []) {
  if (asksForNewRecipe(message)) return [];
  const tokens = prepareRecipeSearch(message).terms.filter((word) => word.length > 2 && !filler.has(word)).slice(0, 16);
  const groups = requestedIngredients(message);
  const proteins = proteinGroups(groups);
  const named = findNamedRecipe(message);
  const { maxMinutes } = readPlanFromMessage(message);
  const stock = new Set(stocked);
  const available = new Set([...groups.flat(), ...stock, ...staples]);
  const only = asksForOnlyIngredients(message);
  const simple = /(?:прост[іийіеое]|нескладн|легкі|\beasy\b|\bsimple\b)/iu.test(message);
  const results = PLANNER_RECIPES.flatMap((recipe) => {
    const rating = score(recipe);
    const minutes = recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0);
    if (rating === null || (maxMinutes && minutes > maxMinutes) || simple && recipe.difficulty === 'hard') return [];
    const { titles, text } = getRecipeSearchIndex(recipe);
    const ids = new Set(recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientId ?? pantryId ?? []));
    if (only && recipe.ingredients.some(({ ingredientId, pantryId }) => !available.has(ingredientId ?? pantryId ?? ''))) return [];
    if (recipe.id !== named?.id && proteins.some((group) => !group.some((id) => ids.has(id)))) return [];
    const matched = groups.filter((idsForProduct) => idsForProduct.some((id) => ids.has(id))).length;
    const inStock = [...ids].filter((id) => stock.has(id)).length;
    const titleHit = tokens.filter((token) => titles.some((title) => title.includes(token))).length;
    if (recipe.id !== named?.id && (groups.length ? matched < Math.min(2, groups.length) : !inStock && !titleHit)) return [];
    const textHit = tokens.filter((token) => text.includes(token)).length;
    const extras = [...ids].filter((id) => !available.has(id)).length;
    return [{ id: recipe.id, matched, named: recipe.id === named?.id,
      rating: Math.max(-40, Math.min(40, rating)) + titleHit * 4 + textHit + inStock * 6 - extras * 2 - minutes / 50
        + (recipe.difficulty === 'easy' ? 5 : 0) }];
  });
  const best = Math.max(0, ...results.map(({ matched }) => matched));
  return results.filter((row) => row.named || row.matched >= Math.min(Math.max(1, best - 1), groups.length))
    .sort((a, b) => Number(b.named) - Number(a.named) || b.matched - a.matched ||
      b.rating - a.rating || a.id.localeCompare(b.id)).slice(0, limit).map(({ id }) => id);
}

export function verifiedSubstitutions(recipe: PlannerRecipe, restrictions: RecipeRestrictions) {
  return recipe.ingredients.flatMap((_, index) => getSubstitutionRules(recipe, index).flatMap((rule) =>
    isSubstitutionCompatible(recipe, rule, restrictions) && !restrictions.avoidedIngredients?.includes(rule.to)
      ? [{ index, rule }] : []));
}

export function standaloneSubstitutions(ids: readonly string[], restrictions: RecipeRestrictions) {
  return ingredientSubstitutionRules.filter((rule) => ids.includes(rule.from) &&
    ![...rule.allergens, ...(getIngredient(rule.to)?.allergens ?? [])].some((id) => restrictions.selectedAllergens.includes(id)) &&
    !rule.dislikes.some((id) => restrictions.selectedDislikes.includes(id)) &&
    !restrictions.avoidedIngredients?.includes(rule.to) &&
    [restrictions.selectedDiet, restrictions.accountDiet].every((diet) => !diet || !rule.excludedDiets.includes(diet)));
}

export function scaleGeneratedRecipe(recipe: GeneratedRecipe, servings: number, language: 'uk' | 'en'): GeneratedRecipe {
  return {
    ...recipe, servings,
    ingredients: recipe.ingredients.map(({ id, quantity, unit }) => ({
      id, unit, quantity: scaleIngredientAmount({ value: quantity, unit }, recipe.servings, servings)!.value,
    })),
    steps: recipe.steps.map((step) => scaleStepMeasurements(step, recipe.servings, servings, language)),
  };
}

export function cookingSafety(recipe: GeneratedRecipe, language: 'uk' | 'en') {
  const ids = recipe.ingredients.map(({ id }) => id);
  const poultry = ids.some((id) => /^(?:chicken|whole_chicken|turkey)(?:_|$)/u.test(id) && !/(?:stock|smoked)/u.test(id));
  const groundMeat = ids.some((id) => /^(?:beef|pork|lamb)_mince$/u.test(id));
  const wholeMeat = ids.some((id) => /^(?:beef|pork|lamb)(?:_|$)/u.test(id) && !/(?:stock|mince|fat)/u.test(id));
  const fish = ids.some((id) => id === 'fish' || id.startsWith('fish_') && !/(?:sauce|smoked|canned|sprats)/u.test(id));
  return [
    poultry && (language === 'uk' ? 'Готуй птицю до 74 °C усередині найтовстішої частини, не торкаючись кістки термометром.'
      : 'Cook poultry to 74 °C (165 °F) in the thickest part without touching bone with the thermometer.'),
    groundMeat && (language === 'uk' ? 'Готуй яловичий, свинячий або баранячий фарш до 71 °C усередині.'
      : 'Cook ground beef, pork or lamb to 71 °C (160 °F).'),
    wholeMeat && (language === 'uk' ? 'Для цілих шматків свинини, яловичини й баранини досягни 63 °C усередині та дай м’ясу відпочити три хвилини.'
      : 'Cook whole cuts of pork, beef or lamb to 63 °C (145 °F) and rest for three minutes.'),
    fish && (language === 'uk' ? 'Готуй рибу до 63 °C усередині.' : 'Cook fish to 63 °C (145 °F).'),
    (poultry || groundMeat || wholeMeat || fish) && (language === 'uk' ? 'Тримай сирі продукти окремо від готових і мий руки та приладдя.'
      : 'Keep raw products apart from ready-to-eat foods and wash hands and utensils.'),
  ].filter((tip): tip is string => Boolean(tip));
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

export function generatedServingSubstitutions(recipe: GeneratedRecipe, restrictions = emptyRestrictions) {
  const last = recipe.steps.at(-1) ?? '';
  if (!/(?:garnish|serv(?:e|ing)|посип|пода[йч]|прикрас)/iu.test(last)) return [];
  return standaloneSubstitutions(recipe.ingredients.map(({ id }) => id), restrictions).flatMap((rule) => {
    const marker = rule.id === 'fresh-parsley' ? /dill|кр[іо]п/iu : rule.id === 'plain-greek-yogurt' ? /sour cream|сметан/iu : undefined;
    const ingredient = recipe.ingredients.find(({ id, unit }) => id === rule.from && rule.units.includes(unit));
    if (!marker || !ingredient || !marker.test(last) || recipe.steps.slice(0, -1).some((step) => marker.test(step)) ||
        recipe.ingredients.some(({ id }) => id === rule.to)) return [];
    return [{ rule, amount: getSubstituteAmount({ value: ingredient.quantity, unit: ingredient.unit }, rule) }];
  });
}
