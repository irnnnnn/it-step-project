import { getIngredient } from '@/src/data/ingredients';
import { isBoundedInteger, MAX_INGREDIENTS } from '@/src/lib/domainValidation';
import { ingredientSubstitutionRules, type IngredientSubstitutionRule } from '@/src/data/ingredientSubstitutionRules';
import type { PantryStock } from '@/src/data/pantryStock';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import { normalizeQuantity, normalizeRecipeAmount, normalizeStock, quantityShortage } from '@/src/lib/measurementUnits';
import { asRecord } from '@/src/lib/localStorage';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { RecipeSummary, RecipeAmount, RecipeNutrition } from '@/src/types/navigation';

export type RecipeSubstitutionChoices = Record<number, string>;
export type SavedRecipeSubstitutions = Record<string, RecipeSubstitutionChoices>;

export const substitutionsByRecipe = new Map<string, IngredientSubstitutionRule[]>();
for (const rule of ingredientSubstitutionRules) {
  for (const id of rule.recipeIds) substitutionsByRecipe.set(id, [...(substitutionsByRecipe.get(id) ?? []), rule]);
}

export function restoreSubstitutionChoices(recipeId: string, value: unknown): RecipeSubstitutionChoices {
  const rules = substitutionsByRecipe.get(recipeId);
  if (!rules) return {};
  return Object.fromEntries(Object.entries(asRecord(value)).flatMap(([index, ruleId]) => {
    const rule = rules.find(({ id }) => id === ruleId);
    return rule && /^(0|[1-9]\d*)$/.test(index) && isBoundedInteger(Number(index), 0, MAX_INGREDIENTS - 1)
      ? [[index, rule.id]] : [];
  }));
}

export function restoreRecipeSubstitutions(value: unknown): SavedRecipeSubstitutions {
  return Object.fromEntries(Object.entries(asRecord(value)).flatMap(([id, raw]) => {
    const choices = restoreSubstitutionChoices(id, raw);
    return Object.keys(choices).length ? [[id, choices]] : [];
  }));
}

export function getSubstitutionRules(recipe: RecipeSummary, index: number): readonly IngredientSubstitutionRule[] {
  const source = recipe.ingredientVariant?.source ?? recipe;
  const ingredient = source.ingredients[index];
  const amount = ingredient?.amount;
  return amount ? (substitutionsByRecipe.get(source.id) ?? []).filter((rule) =>
    (ingredient.ingredientId ?? ingredient.pantryId) === rule.from && rule.units.includes(amount.unit)) : [];
}

export function isSubstitutionCompatible(recipe: RecipeSummary, rule: IngredientSubstitutionRule, settings: RecipeRestrictions): boolean {
  const source = (recipe.ingredientVariant?.source ?? recipe) as RecipeSummary & Partial<PlannerRecipe>;
  const { selectedAllergens, selectedDislikes, selectedDiet, accountDiet, avoidedIngredients } = settings;
  // Allergens are checked both on the curated rule and on the product catalog entry, so neither can mask the other.
  const allergens = [...rule.allergens, ...(getIngredient(rule.to)?.allergens ?? [])];
  // These recipes retain their original dietary classifications. A replacement cannot clear a whole-dish restriction.
  return !allergens.some((allergen) => selectedAllergens.includes(allergen)) &&
    !avoidedIngredients?.includes(rule.to) &&
    (!selectedAllergens.length || Boolean(source.allergens && !source.allergens.some((allergen) => selectedAllergens.includes(allergen)))) &&
    !rule.dislikes.some((food) => selectedDislikes.includes(food)) &&
    (!selectedDislikes.length || Boolean(source.dislikableIngredients && !source.dislikableIngredients.some((food) => selectedDislikes.includes(food)))) &&
    [selectedDiet, accountDiet].every((diet) => !diet || diet === 'no_limits' ||
      (!rule.excludedDiets.includes(diet) && Boolean(source.diets?.includes(diet))));
}

export function getSubstituteAmount(amount: RecipeAmount, rule: IngredientSubstitutionRule): RecipeAmount {
  return { ...amount, value: amount.value * rule.ratio };
}

const nutritionKeys = ['kcal', 'proteinG', 'fatG', 'carbsG'] as const;

export function applyRecipeSubstitutions<T extends RecipeSummary>(recipe: T, choices: RecipeSubstitutionChoices | undefined, settings: RecipeRestrictions): T {
  const source = (recipe.ingredientVariant?.source ?? recipe) as T;
  if (!choices || Object.keys(choices).length === 0) return source;
  const selected = Object.entries(choices).flatMap(([key, ruleId]) => {
    const index = Number(key);
    const rule = getSubstitutionRules(source, index).find(({ id }) => id === ruleId);
    if (!rule || !isSubstitutionCompatible(source, rule, settings)) return [];
    return [{ index, rule, amount: getSubstituteAmount(source.ingredients[index].amount!, rule) }];
  });
  if (!selected.length) return source;

  const ingredients = [...source.ingredients];
  const englishIngredients = [...source.english.ingredients];
  const nutrition: RecipeNutrition | null = source.nutrition ? { ...source.nutrition } : null;
  let partial = !nutrition;
  for (const { index, rule, amount } of selected) {
    ingredients[index] = { name: rule.name.uk, note: rule.ingredientNote?.uk, amount, ingredientId: rule.to, pantryId: rule.to };
    englishIngredients[index] = { name: rule.name.en, note: rule.ingredientNote?.en };
    if (!nutrition || rule.nutrition === 'same') continue;
    const original = source.ingredients[index].amount;
    if (!rule.nutrition || original?.unit !== 'g' || amount.unit !== 'g') {
      partial = true;
      continue;
    }
    for (const key of nutritionKeys) {
      nutrition[key] += (rule.nutrition.to[key] * amount.value - rule.nutrition.from[key] * original.value) / (100 * source.baseServings);
    }
  }
  if (nutrition && source.nutrition) for (const key of nutritionKeys) {
    if (!Number.isFinite(nutrition[key]) || nutrition[key] < 0) {
      nutrition[key] = source.nutrition[key];
      partial = true;
    } else nutrition[key] = normalizeQuantity(nutrition[key]);
  }

  function updateSteps(steps: RecipeSummary['steps'], language: 'uk' | 'en') {
    return steps?.map((step) => {
      let instruction = step.instruction;
      for (const { rule } of selected) {
        const patches = rule.patches?.[source.id] ?? rule.patches?.['*'];
        for (const [match, replacement] of patches?.[language] ?? []) instruction = instruction.replace(match, replacement);
      }
      return instruction === step.instruction ? step : { ...step, instruction };
    });
  }

  const planner = 'pantryIds' in source ? { pantryIds: [...new Set(ingredients.flatMap(({ pantryId }) => pantryId ? [pantryId] : []))] } : {};
  return {
    ...source, ...planner, ingredients, nutrition, steps: updateSteps(source.steps, 'uk'),
    english: { ...source.english, ingredients: englishIngredients, steps: updateSteps(source.english.steps, 'en') },
    ingredientVariant: { source, applied: Object.fromEntries(selected.map(({ index, rule }) => [index, rule.id])), nutrition: partial ? 'partial' : 'estimated' },
  };
}

export function getSubstituteStock(amount: RecipeAmount, stock?: PantryStock) {
  if (!stock) return { kind: 'missing' } as const;
  if (stock.quantity === null) return { kind: 'unknown' } as const;
  const available = normalizeStock(stock.quantity, stock.unit);
  const required = normalizeRecipeAmount(amount);
  if (available.unit !== required.unit) return { kind: 'incompatible' } as const;
  return { kind: quantityShortage(required.value, available.value) === 0 ? 'enough' : 'partial', amount: available } as const;
}
