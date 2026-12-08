import expansionRecipeGroups from './expansionRecipeGroups.json';

export const RECIPE_THEMES = [
  { id: 'home', uk: 'Домашня кухня', en: 'Home cooking' },
  { id: 'today', uk: 'Що приготувати сьогодні', en: 'What to cook today' },
  { id: 'pantry', uk: 'З того, що є вдома', en: 'From the pantry' },
  { id: 'quick', uk: 'До 30 хвилин', en: 'Up to 30 minutes' },
  { id: 'budget', uk: 'Бюджетні страви', en: 'Budget-friendly dishes' },
  { id: 'leftovers', uk: 'Із залишків', en: 'Use leftovers' },
  { id: 'batch', uk: 'На декілька днів', en: 'Batch cooking' },
  { id: 'ukrainian', uk: 'Українська кухня', en: 'Ukrainian cooking' },
  { id: 'breakfast', uk: 'Сніданки', en: 'Breakfasts' },
  { id: 'main_meals', uk: 'Обіди та вечері', en: 'Lunch & dinner' },
  { id: 'baking', uk: 'Випічка та десерти', en: 'Baking & desserts' },
] as const;

export type RecipeThemeId = typeof RECIPE_THEMES[number]['id'];

// Dishes that portion well as a batch, selected from soups, stews, roasts and casseroles.
export const BATCH_COOKING_RECIPES: ReadonlySet<string> = new Set([
  ...expansionRecipeGroups.batch,
  'ukrainian-borscht', 'homemade-plov', 'meatball-soup', 'white-bean-borscht', 'prune-beet-borscht',
  'millet-sauerkraut-kapusniak', 'smoked-rib-split-pea-soup', 'mushroom-pearl-barley-soup', 'white-bean-tomato-stew-soup',
  'pork-prune-stew', 'sliced-pork-carrot-roast', 'beef-carrot-gravy-stew', 'beef-cabbage-tomato-braise',
  'bell-peppers-beef-rice', 'lazy-cabbage-rolls-beef', 'porcupine-beef-meatballs', 'pork-beef-meatloaf',
  'tomato-beef-macaroni-bake', 'green-bean-pasta-bake', 'spinach-cottage-cheese-pasta-bake',
  'mushroom-cheese-rice-bake', 'buckwheat-cabbage-casserole', 'white-bean-pumpkin-stew',
  'kidney-bean-vegetable-chili', 'chickpea-cabbage-tomato-stew', 'shepherds-pie', 'erwtensoep', 'irish-stew',
]);
