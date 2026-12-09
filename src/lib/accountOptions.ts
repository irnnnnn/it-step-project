export const NUTRITION_GOALS = ['balanced', 'weight-loss', 'maintenance', 'weight-gain', 'protein', 'budget', 'quick', 'less-waste'] as const;
export const NUTRITION_GOAL_LABELS: Record<typeof NUTRITION_GOALS[number], { uk: string; en: string }> = {
  balanced: { uk: 'Збалансоване харчування', en: 'Balanced eating' },
  'weight-loss': { uk: 'Зниження ваги', en: 'Lose weight' },
  maintenance: { uk: 'Підтримання ваги', en: 'Maintain weight' },
  'weight-gain': { uk: 'Набір ваги', en: 'Gain weight' },
  protein: { uk: 'Більше білка', en: 'Increase protein' },
  budget: { uk: 'Економія коштів', en: 'Save money' },
  quick: { uk: 'Менше часу на готування', en: 'Spend less time cooking' },
  'less-waste': { uk: 'Менше харчових відходів', en: 'Reduce food waste' },
};
export const STORES = ['atb', 'silpo', 'varus', 'fozzy', 'tavria', 'kopiyka', 'metro'] as const;
export const FOOD_FAVORITE_LIMIT = 12;
export const CUISINE_LIMIT = 12;
export const RECENT_RECIPE_LIMIT = 10;
export const HIDDEN_RECOMMENDATION_LIMIT = 24;
export const RECOMMENDED_DISH_TYPES = ['starter', 'soup', 'salad', 'main', 'side', 'dessert', 'bread', 'drink', 'sauce'] as const;

export const PERSONAL_KEYS = {
  profiles: 'smakota-account-profile',
  foodPreferences: 'smakota-account-food',
  nutritionGoals: 'smakota-account-goals',
  householdDefaults: 'smakota-account-household',
  shoppingPreferences: 'smakota-account-shopping',
  appPreferences: 'smakota-account-display',
  recipeActivity: 'smakota-account-recent',
  recommendationPreferences: 'smakota-account-recommendations',
} as const;
export const PERSONAL_COLLECTIONS = Object.keys(PERSONAL_KEYS) as Array<keyof typeof PERSONAL_KEYS>;
