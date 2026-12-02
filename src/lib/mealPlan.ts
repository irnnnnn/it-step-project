import { MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { PantryStock } from '@/src/data/pantryStock';
import { calculateGroceries, type RecipeSelection } from '@/src/lib/groceryRequirements';
import { asRecord, readInteger } from '@/src/lib/localStorage';
import { getCompatibleRecipe, type RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { MealTypeId, SupermarketInfo, WeekDayId } from '@/src/types/supermarket';

export interface MealSlot {
  day: WeekDayId;
  meal: MealTypeId;
}

export interface MenuEntry extends MealSlot {
  id: string;
  recipeId: string;
  servings: number;
}

export type MenuEntryDraft = Omit<MenuEntry, 'id'> & { id?: string };

export function getMenuSlots(days: readonly WeekDayId[], meals: readonly MealTypeId[]): MealSlot[] {
  return WEEK_DAYS.filter(({ id }) => days.includes(id)).flatMap(({ id: day }) =>
    MEAL_OPTIONS.filter(({ id }) => meals.includes(id)).map(({ id: meal }) => ({ day, meal }))
  );
}

export function restoreMenuEntries(raw: unknown): MenuEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((item) => {
    const { id, recipeId, day, meal, servings } = asRecord(item);
    if (typeof id !== 'string' || !id.trim() || seen.has(id) || typeof recipeId !== 'string' || !recipeId.trim()) return [];
    const parsedDay = WEEK_DAYS.find((option) => option.id === day)?.id;
    const parsedMeal = MEAL_OPTIONS.find((option) => option.id === meal)?.id;
    const parsedServings = readInteger(servings, 1, Number.MAX_SAFE_INTEGER);
    if (!parsedDay || !parsedMeal || parsedServings === undefined) return [];
    seen.add(id);
    return [{ id, recipeId, day: parsedDay, meal: parsedMeal, servings: parsedServings }];
  });
}

export function migrateFlatMenu(raw: unknown, days: WeekDayId[], meals: MealTypeId[], servings: number): MenuEntry[] {
  if (!Array.isArray(raw)) return [];
  const recipeIds = [...new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim() !== ''))];
  const slots = getMenuSlots(days.length ? days : ['mon'], meals.length ? meals : ['lunch']);
  return recipeIds.map((recipeId, index) => ({
    ...slots[index % slots.length], id: `legacy-${index}`, recipeId, servings,
  }));
}

export function getMenuRecipeSelections(
  entries: readonly MenuEntry[],
  catalog: ReadonlyMap<string, PlannerRecipe>,
  restrictions: RecipeRestrictions,
): RecipeSelection[] {
  const compatible = new Map<string, PlannerRecipe | null>();
  return entries.flatMap(({ recipeId, servings }) => {
    if (!compatible.has(recipeId)) {
      const recipe = catalog.get(recipeId);
      compatible.set(recipeId, recipe ? getCompatibleRecipe(recipe, restrictions) : null);
    }
    const recipe = compatible.get(recipeId);
    return recipe ? [{ recipe, servings }] : [];
  });
}

interface AutoMenuOptions {
  slots: readonly MealSlot[];
  recipes: readonly PlannerRecipe[];
  servings: number;
  pantry: Readonly<Record<string, PantryStock>>;
  store: SupermarketInfo;
  weeklyBudget: number;
}

export function fillEmptyMenuSlots(entries: MenuEntry[], options: AutoMenuOptions): MenuEntry[] {
  const { slots, recipes, servings, pantry, store, weeklyBudget } = options;
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const usedRecipeIds = new Set(entries.map(({ recipeId }) => recipeId));
  const entryIds = new Set(entries.map(({ id }) => id));
  const selections = entries.flatMap(({ recipeId, servings }) => {
    const recipe = byId.get(recipeId);
    return recipe ? [{ recipe, servings }] : [];
  });
  const additions: MenuEntry[] = [];
  let nextId = 0;

  for (const slot of slots) {
    if (entries.some(({ day, meal }) => day === slot.day && meal === slot.meal)) continue;
    const candidates = recipes.filter(({ meals }) => meals.includes(slot.meal));
    const preferredOrder = [
      ...candidates.filter(({ id }) => !usedRecipeIds.has(id)),
      ...candidates.filter(({ id }) => usedRecipeIds.has(id)),
    ];
    for (const recipe of preferredOrder) {
      const candidate = { recipe, servings };
      const combined = calculateGroceries([...selections, candidate], pantry, store);
      if (combined.estimatedBuyUah > weeklyBudget) continue;
      while (entryIds.has(`auto-${nextId}`)) nextId++;
      additions.push({ ...slot, id: `auto-${nextId++}`, recipeId: recipe.id, servings });
      selections.push(candidate);
      usedRecipeIds.add(recipe.id);
      break;
    }
  }
  return additions.length > 0 ? [...entries, ...additions] : entries;
}
