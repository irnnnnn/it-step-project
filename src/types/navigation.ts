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
  note?: string;
}

export interface RecipeStep {
  stepNumber: string;
  title?: string;
  instruction: string;
  minutes?: number;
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
  servingsLabel: string;
  shortDescription: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

export interface DemoRecipe extends RecipeContent {
  id: string;
  category: 'Сніданок' | 'Обід' | 'Вечеря' | 'Перекус';
  imageSrc: string;
  aspectClassName: string;
  columnClassName: string;
  cookingTimeMinutes: number;
  waitingTimeMinutes?: number;
  nutrition: RecipeNutrition;
  english: RecipeContent;
  credits?: {
    recipe?: boolean;
    generatedImage?: boolean;
    photo?: { url: string; author: string; license: string; licenseUrl: string };
  };
}
