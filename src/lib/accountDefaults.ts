import type { PERSONAL_KEYS } from './accountOptions';
import type { UserPayload } from './firebase/userSchema';

type PersonalDocument = keyof typeof PERSONAL_KEYS;

export const ACCOUNT_DEFAULTS: { [C in PersonalDocument]: UserPayload<C> } = {
  profiles: { displayName: '' },
  foodPreferences: { favorites: [], avoidedIngredients: [], cuisines: [], disliked: [], allergens: [], diet: null, appliances: null, maxMinutes: null, maxDifficulty: null },
  nutritionGoals: { goal: null, kcal: null, proteinG: null, fatG: null, carbsG: null },
  householdDefaults: { adults: null, children: null, servings: null, mealsPerDay: null, meals: [], cookDays: null, useLeftovers: null },
  shoppingPreferences: { budget: null, store: null, priorities: [], mode: null },
  appPreferences: { systemTheme: false, recommendations: true, avatar: 'provider' },
  recipeActivity: { viewed: [] },
  recommendationPreferences: { hidden: [], learnAfter: null, dishTypes: [], dishBudget: null },
};
