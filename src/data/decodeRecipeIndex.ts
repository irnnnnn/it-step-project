import { getIngredient } from './ingredients';
import type { PlannerRecipe } from './plannerRecipes';
import type { RecipeAmount, RecipeIngredient } from '@/src/types/navigation';

type PackedIngredient = [
  id: string, amount: number | null, unit?: RecipeAmount['unit'] | null,
  name?: string | null, note?: string | null, nameEn?: string | null, noteEn?: string | null,
  basis?: RecipeIngredient['measurementBasis'] | null, alternatives?: string[],
];

type PackedRecipe = Omit<PlannerRecipe, 'ingredients' | 'english' | 'pantryIds'> & {
  ingredients: PackedIngredient[];
  english: [title: string, description: string, alt?: string];
};

export function decodeRecipeIndex(index: PackedRecipe[]): PlannerRecipe[] {
  return index.map(({ ingredients: packed, english: [title, shortDescription, imageAlt = title], ...summary }) => {
    const ingredients: RecipeIngredient[] = [];
    const englishIngredients: PlannerRecipe['english']['ingredients'] = [];
    const pantryIds = new Set<string>();
    for (const [ingredientId, value, unit, name, note, nameEn, noteEn, basis, alternatives] of packed) {
      const definition = getIngredient(ingredientId);
      const pantryId = definition?.kind ? undefined : ingredientId;
      if (pantryId) pantryIds.add(pantryId);
      ingredients.push({
        ingredientId, pantryId, name: name ?? definition?.label ?? ingredientId,
        amount: value === null ? null : { value, unit: unit ?? 'g' },
        ...(note && { note }), ...(basis && { measurementBasis: basis }),
        ...(alternatives?.length && { alternativeIngredientIds: alternatives }),
      });
      englishIngredients.push({ name: nameEn ?? definition?.labelEn ?? ingredientId, ...(noteEn && { note: noteEn }) });
    }
    return {
      ...summary, ingredients, pantryIds: [...pantryIds],
      english: { title, imageAlt, shortDescription, ingredients: englishIngredients },
    };
  });
}
