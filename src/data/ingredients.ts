import ingredientData from '@/src/data/ingredients.json';
import type { AllergenId, HomePantryItem } from '@/src/types/supermarket';
import type { RecipeAmount } from '@/src/types/navigation';

export interface BaseIngredient extends HomePantryItem {
  labelEn: string;
  kind?: 'household' | 'supply';
  allergens?: AllergenId[];
  synonyms?: { uk: readonly string[]; en: readonly string[] };
  measurementUnits?: readonly ('g' | 'ml' | 'piece')[];
  typicalPackages?: readonly RecipeAmount[];
  storage?: 'chilled' | 'frozen' | 'dry';
  nutritionPer100g?: { fdcId: number; kcal: number; proteinG: number; fatG: number; carbsG: number };
}

export const INGREDIENTS: readonly BaseIngredient[] = ingredientData as BaseIngredient[];

const ingredientIndex = new Map(INGREDIENTS.map((ingredient) => [ingredient.id, ingredient]));

export function getIngredient(id: string | undefined) {
  return id === undefined ? undefined : ingredientIndex.get(id);
}

// Only aliases with the same culinary identity. Ambiguous historic ids remain in the registry.
export const LEGACY_INGREDIENT_IDS = {
  aubergine: 'eggplant',
  chili: 'chilli',
  courgette: 'zucchini',
  garbanzo: 'chickpeas',
  green_onion: 'spring_onion',
  hake_fillet: 'hake',
  scallion: 'spring_onion',
} as const;

export function canonicalIngredientId(id: string): string {
  return Object.hasOwn(LEGACY_INGREDIENT_IDS, id) ? LEGACY_INGREDIENT_IDS[id as keyof typeof LEGACY_INGREDIENT_IDS] : id;
}
