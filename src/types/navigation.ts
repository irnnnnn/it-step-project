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
}

export interface RecipeStep {
  stepNumber: string;
  title: string;
  instruction: string;
}

export interface DemoRecipe {
  id: string;
  category: 'Сніданок' | 'Обід' | 'Вечеря';
  title: string;
  imageSrc: string;
  imageAlt: string;
  aspectClassName: string;
  columnClassName: string;
  cookingTimeMinutes: number;
  servingsLabel: string;
  shortDescription: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

export interface PlaceholderSectionInfo {
  route: Exclude<AppRoute, '/' | '/cook'>;
  title: string;
  subtitle: string;
  plannedFeatures: string[];
}
