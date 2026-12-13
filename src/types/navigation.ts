export type AppRoute = '/' | '/cook' | '/pantry' | '/recipes' | '/cookbook' | '/menu' | '/shopping-list' | '/account' | '/assistant';

export interface NavItem {
  label: string;
  href: AppRoute;
}

export interface HowItWorksStep {
  id: string;
  number: string;
  title: string;
  description: string;
  iconName: 'basket' | 'search' | 'utensils';
}

export type RecipeUnit =
  | 'g' | 'ml' | 'piece' | 'tsp' | 'tbsp'
  | 'clove' | 'pinch' | 'slice' | 'sprig' | 'head' | 'small_head' | 'large_sheet';

export interface RecipeAmount {
  value: number;
  unit: RecipeUnit;
}

interface RecipeIngredientText {
  name: string;
  note?: string;
}

export interface RecipeIngredient extends RecipeIngredientText {
  amount: RecipeAmount | null;
  ingredientId?: string;
  /** Compatibility for consumers of tracked pantry ingredients. */
  pantryId?: string;
  alternativeIngredientIds?: string[];
  measurementBasis?: 'cooked' | 'drained';
}

export interface RecipeStep {
  stepNumber: string;
  title?: string;
  instruction: string;
  minutes?: number;
  scaleMeasurements?: true;
}

export interface RecipeNutrition {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

interface RecipeContent {
  title: string;
  imageAlt: string;
  shortDescription: string;
  steps?: RecipeStep[];
}

export interface RecipeSummary extends RecipeContent {
  id: string;
  category: 'Сніданок' | 'Обід' | 'Вечеря' | 'Перекус';
  imageSrc: string;
  aspectClassName: string;
  columnClassName: string;
  cookingTimeMinutes: number;
  preparationTimeMinutes?: number;
  useLeftovers?: true;
  waitingTimeMinutes?: number;
  baseServings: number;
  ingredients: RecipeIngredient[];
  nutrition: RecipeNutrition | null;
  english: RecipeContent & { ingredients: RecipeIngredientText[] };
  methodLabel?: { uk: string; en: string };
  ingredientVariant?: { source: RecipeSummary; applied: Record<number, string>; nutrition: 'estimated' | 'partial' };
  credits?: {
    recipe?: boolean;
    generatedImage?: boolean;
    photo?: { url: string; author: string; license: string; licenseUrl: string };
  };
}

export interface DemoRecipe extends RecipeSummary {
  steps: RecipeStep[];
  english: RecipeSummary['english'] & { steps: RecipeStep[] };
  ingredientVariant?: {
    source: DemoRecipe;
    applied: Record<number, string>;
    nutrition: 'estimated' | 'partial';
  };
}
