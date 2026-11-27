export type AppRoute = '/' | '/cook' | '/pantry' | '/recipes' | '/shopping-list';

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

export interface RecipeIngredient {
  name: string;
  amount: string;
  pantryId?: string;
}

export interface RecipeStep {
  stepNumber: string;
  title: string;
  instruction: string;
}

export interface RecipeNutrition {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface DemoRecipe {
  id: string;
  category: 'Сніданок' | 'Обід' | 'Вечеря' | 'Перекус';
  title: string;
  imageSrc: string;
  imageAlt: string;
  aspectClassName: string;
  columnClassName: string;
  cookingTimeMinutes: number;
  servingsLabel: string;
  nutrition: RecipeNutrition;
  shortDescription: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}
