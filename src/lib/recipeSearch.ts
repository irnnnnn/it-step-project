import { getIngredient } from '@/src/data/ingredients';
import type { DemoRecipe } from '@/src/types/navigation';

export function normalizeRecipeSearch(text: string): string {
  return text.toLowerCase().replaceAll(/[’ʼ`‘]/gu, "'")
    .normalize('NFD').replaceAll(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').trim();
}

export function ingredientSearchNames(id: string | undefined): readonly string[] {
  const ingredient = getIngredient(id);
  return ingredient ? [ingredient.label, ingredient.labelEn, ...(ingredient.synonyms?.uk ?? []), ...(ingredient.synonyms?.en ?? [])] : [];
}

const searchFields = new WeakMap<DemoRecipe, readonly string[]>();

export function getRecipeSearchFields(recipe: DemoRecipe): readonly string[] {
  const cached = searchFields.get(recipe);
  if (cached) return cached;
  const fields = [
    ...[recipe, recipe.english].flatMap(({ title, shortDescription, ingredients }) =>
      [title, shortDescription, ...ingredients.flatMap(({ name, note }) => note ? [name, `${name} ${note}`] : [name])]),
    ...recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientSearchNames(ingredientId ?? pantryId)),
  ].map(normalizeRecipeSearch);
  searchFields.set(recipe, fields);
  return fields;
}
