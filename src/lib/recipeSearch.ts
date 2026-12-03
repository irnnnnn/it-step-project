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

export function getRecipeSearchFields(recipe: DemoRecipe): string[] {
  return [
    ...[recipe, recipe.english].flatMap(({ title, shortDescription, ingredients }) =>
      [title, shortDescription, ...ingredients.flatMap(({ name, note }) => note ? [name, `${name} ${note}`] : [name])]),
    ...recipe.ingredients.flatMap(({ ingredientId, pantryId }) => ingredientSearchNames(ingredientId ?? pantryId)),
  ].map(normalizeRecipeSearch);
}
