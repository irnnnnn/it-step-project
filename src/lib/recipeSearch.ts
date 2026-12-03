import type { DemoRecipe } from '@/src/types/navigation';

export function normalizeRecipeSearch(text: string): string {
  return text.toLowerCase().replaceAll(/[’ʼ`‘]/gu, "'")
    .normalize('NFD').replaceAll(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').trim();
}

export function getRecipeSearchFields(recipe: DemoRecipe): string[] {
  return [recipe, recipe.english].flatMap(({ title, shortDescription, ingredients }) =>
    [title, shortDescription, ...ingredients.map(({ name }) => name)].map(normalizeRecipeSearch)
  );
}
