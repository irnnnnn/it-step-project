import { performance } from 'node:perf_hooks';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { ACCOUNT_DEFAULTS as defaults } from '@/src/lib/accountDefaults';
import { createRecommendationModel, groupRecommendations } from '@/src/lib/recommendations';
import type { PantryStock } from '@/src/data/pantryStock';

const pantry: Record<string, PantryStock> = {
  potato: { quantity: 1800, unit: 'g' }, onion: { quantity: 600, unit: 'g' },
  carrot: { quantity: 300, unit: 'g' }, milk: { quantity: 900, unit: 'ml' },
};
const settings = {
  pantry, details: { potato: { ingredientId: 'potato', name: null, expiresOn: '2026-12-10', openedOn: '2026-12-08',
    stock: { quantity: null, unit: null } } },
  store: SUPERMARKETS[0], food: defaults.foodPreferences, goals: { ...defaults.nutritionGoals, kcal: 1900, proteinG: 100 },
  preferences: defaults.recommendationPreferences, recipes: new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe])),
  restrictions: { selectedAllergens: [], selectedDislikes: [], selectedDiet: 'no_limits' as const },
  today: '2026-12-09', history: [], favoriteIds: [], servings: 4, mealsPerDay: 3, weeklyBudget: 2800,
};
const median = (samples: number[]) => samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)].toFixed(1);
for (const count of [500, 1000, 2000]) {
  const recipes = Array.from({ length: count }, (_, index) => {
    const recipe = PLANNER_RECIPES[index % PLANNER_RECIPES.length];
    return index < PLANNER_RECIPES.length ? recipe : { ...recipe, id: `${recipe.id}-benchmark-${index}` };
  });
  const cold = [];
  const cached = [];
  for (let trial = 0; trial < 7; trial++) {
    const model = createRecommendationModel(settings);
    const rank = () => groupRecommendations(recipes.flatMap((recipe) => model.evaluate(recipe) ?? []));
    const start = performance.now();
    rank();
    const warmed = performance.now();
    rank();
    if (trial > 0) {
      cold.push(warmed - start);
      cached.push(performance.now() - warmed);
    }
  }
  console.log(`${count} records: cold ${median(cold)} ms · cached ${median(cached)} ms (median of 6)`);
}
