import { performance } from 'node:perf_hooks';
import { HOME_PANTRY_ITEMS } from '../src/data/planner';
import { PLANNER_RECIPES } from '../src/data/plannerRecipes';
import { SUPERMARKETS } from '../src/data/supermarkets';
import { buildRecipeCatalog, DEFAULT_RECIPE_FILTERS, filterRecipeCatalog } from '../src/lib/recipeCatalog';
import { fillEmptyMenuSlots, getMenuSlots } from '../src/lib/mealPlan';
import { createMenuBudgetEvaluator } from '../src/lib/menuBudget';

const store = SUPERMARKETS[0];
const pantry = Object.fromEntries(HOME_PANTRY_ITEMS.slice(0, 20).map(({ id }) => [id, { quantity: 200, unit: 'g' as const }]));
const slots = getMenuSlots(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], ['lunch', 'dinner']);
const search = ['', 'курка', 'chicken', 'tomato', 'борщ'];
const rounds = 3;

for (const size of [150, 300, 500, 1000]) {
  const recipes = Array.from({ length: size }, (_, i) => {
    const recipe = PLANNER_RECIPES[i % PLANNER_RECIPES.length];
    return i < PLANNER_RECIPES.length ? recipe : { ...recipe, id: `bench-${i}-${recipe.id}` };
  });
  const runs: number[][] = [];
  for (let i = 0; i <= rounds; i++) {
    const start = performance.now();
    const catalog = buildRecipeCatalog(recipes, pantry, store);
    const built = performance.now();
    for (const query of search) filterRecipeCatalog(catalog, DEFAULT_RECIPE_FILTERS, query, 'pantry');
    const filtered = performance.now();
    const evaluate = createMenuBudgetEvaluator(pantry, store);
    let quotes = 0;
    const plan = fillEmptyMenuSlots([], { slots, recipes, servings: 2, weeklyBudget: 3500,
      evaluate: (selections) => { quotes++; return evaluate(selections); } });
    const planned = performance.now();
    if (catalog.length !== size || plan.length === 0) throw new Error('Invalid benchmark fixture');
    if (i > 0) runs.push([built - start, filtered - built, planned - filtered, quotes, plan.length]);
  }
  console.log(size, ...runs[0].map((_, index) => runs.map((run) => run[index]).sort((a, b) => a - b)[1].toFixed(1)));
}
