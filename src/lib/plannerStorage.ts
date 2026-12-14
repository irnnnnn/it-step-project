import {
  BUDGET_MAX, BUDGET_MIN, COMMON_DISLIKES, DIET_STYLES, STORED_KITCHEN_APPLIANCES, MAJOR_ALLERGENS,
  MAX_DINERS_PER_GROUP, MEAL_OPTIONS, PLANNER_STEPS, RECIPE_VIBES, WEEK_DAYS, type PlannerStepId,
} from '@/src/data/planner';
import { isEntityId } from '@/src/lib/domainValidation';
import { asRecord, readIds, readInteger } from '@/src/lib/localStorage';
import { getPlannedServings } from '@/src/lib/groceryRequirements';
import { migrateFlatMenu, restoreMenuEntries, type MenuEntry } from '@/src/lib/mealPlan';
import { DEFAULT_MENU_PREFERENCES, MENU_MODES, MENU_DIFFICULTY, MENU_TIME_LIMITS, type MenuPreferences } from '@/src/lib/menuPreferences';
import { currentMenuWeek, isMenuWeek } from '@/src/lib/menuWeeks';
import { restoreRecipeSubstitutions, type SavedRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import type { AllergenId, DietStyleId, DinersState, DislikedFoodId, KitchenApplianceId, MealTypeId, RecipeVibeId, StoredKitchenApplianceId, WeekDayId } from '@/src/types/supermarket';

export interface PlannerState {
  activeStep: PlannerStepId;
  hasReachedSummary: boolean;
  diners: DinersState;
  selectedMeals: MealTypeId[];
  selectedDays: WeekDayId[];
  selectedAppliances: StoredKitchenApplianceId[];
  hasSelectedAppliances: boolean;
  selectedDiet: DietStyleId;
  selectedVibes: RecipeVibeId[];
  selectedAllergens: AllergenId[];
  selectedDislikes: DislikedFoodId[];
  usePantryForPlan: boolean;
  weeklyBudget: number;
  menuPreferences: MenuPreferences;
  excludedRecipeIds: string[];
  menuEntries: MenuEntry[];
  menuWeek: string;
  legacyMenuWeek: string;
  savedMenuWeeks: Record<string, { entries: MenuEntry[]; initialized: boolean }>;
  hasInitializedPlan: boolean;
  recipeSubstitutions: SavedRecipeSubstitutions;
}

export const PLANNER_STORAGE_KEY = 'smakota-planner';
const ENTRY_SUBSTITUTIONS_VERSION = 3;
export const PLANNER_STORAGE_VERSION = 4;
export const PLANNER_READ_VERSIONS = [1, 2, ENTRY_SUBSTITUTIONS_VERSION, PLANNER_STORAGE_VERSION];
const DEFAULT_APPLIANCES: KitchenApplianceId[] = ['stove', 'oven'];
export const KITCHEN_STEP_INDEX = PLANNER_STEPS.findIndex(({ id }) => id === 'kitchen');

export function restorePlanner(saved: Record<string, unknown>, version = PLANNER_STORAGE_VERSION, defaultWeek = currentMenuWeek()): PlannerState {
  const savedDiners = asRecord(saved.diners);
  const diners = {
    adults: readInteger(savedDiners.adults, 0, MAX_DINERS_PER_GROUP) ?? 2,
    children: readInteger(savedDiners.children, 0, MAX_DINERS_PER_GROUP) ?? 0,
  };
  const selectedMeals = readIds(saved.selectedMeals, MEAL_OPTIONS, ['lunch', 'dinner']);
  const selectedDays = readIds(saved.selectedDays, WEEK_DAYS, ['mon', 'wed', 'fri']);
  const activeStep = saved.activeStep === 'dislikes' ? 'allergies' : PLANNER_STEPS.find(({ id }) => id === saved.activeStep)?.id ?? 'supermarket';
  const isLegacyPlan = saved.menuEntries === undefined;
  const entries = isLegacyPlan
    ? migrateFlatMenu(saved.plannedRecipeIds, selectedDays, selectedMeals, getPlannedServings(diners))
    : restoreMenuEntries(saved.menuEntries);
  const recipeSubstitutions = restoreRecipeSubstitutions(saved.recipeSubstitutions);
  const menuEntries = version < ENTRY_SUBSTITUTIONS_VERSION
    ? entries.map((entry) => ({ ...entry, substitutions: entry.substitutions ?? recipeSubstitutions[entry.recipeId] ?? {} }))
    : entries;
  const hasInitializedPlan = typeof saved.hasInitializedPlan === 'boolean'
    ? saved.hasInitializedPlan
    : menuEntries.length > 0 || activeStep === 'summary';
  const selectedAppliances = readIds(saved.selectedAppliances, STORED_KITCHEN_APPLIANCES, DEFAULT_APPLIANCES);
  const progressedPastKitchen = PLANNER_STEPS.findIndex(({ id }) => id === activeStep) > KITCHEN_STEP_INDEX;
  const hasSelectedAppliances = typeof saved.hasSelectedAppliances === 'boolean'
    ? saved.hasSelectedAppliances
    : progressedPastKitchen || saved.hasReachedSummary === true || (isLegacyPlan && hasInitializedPlan) ||
      selectedAppliances.length !== DEFAULT_APPLIANCES.length ||
      selectedAppliances.some((id) => id === 'grill' || !DEFAULT_APPLIANCES.includes(id));

  const preferences = asRecord(saved.menuPreferences);
  const legacyMenuWeek = isMenuWeek(saved.legacyMenuWeek) ? saved.legacyMenuWeek
    : isMenuWeek(saved.menuWeek) ? saved.menuWeek : defaultWeek;
  const menuWeek = isMenuWeek(saved.menuWeek) ? saved.menuWeek : legacyMenuWeek;
  const savedMenuWeeks = Object.fromEntries(Object.entries(asRecord(saved.savedMenuWeeks)).flatMap(([week, raw]) => {
    if (!isMenuWeek(week) || week === menuWeek) return [];
    const { entries, initialized } = asRecord(raw);
    return [[week, { entries: restoreMenuEntries(entries), initialized: initialized === true }]];
  }));
  return {
    activeStep,
    hasReachedSummary: saved.hasReachedSummary === true || activeStep === 'summary' || (isLegacyPlan && hasInitializedPlan),
    diners,
    selectedMeals,
    selectedDays,
    selectedAppliances,
    hasSelectedAppliances,
    selectedDiet: DIET_STYLES.find(({ id }) => id === saved.selectedDiet)?.id ?? 'no_limits',
    selectedVibes: readIds(saved.selectedVibes, RECIPE_VIBES, ['home_classic']),
    selectedAllergens: readIds(saved.selectedAllergens, MAJOR_ALLERGENS, []),
    selectedDislikes: readIds(saved.selectedDislikes, COMMON_DISLIKES, []),
    usePantryForPlan: saved.usePantryForPlan !== false,
    weeklyBudget: readInteger(saved.weeklyBudget, BUDGET_MIN, BUDGET_MAX) ?? 3500,
    menuPreferences: {
      mode: MENU_MODES.find((mode) => mode === preferences.mode) ?? DEFAULT_MENU_PREFERENCES.mode,
      useLeftovers: preferences.useLeftovers === true,
      maxMinutes: MENU_TIME_LIMITS.find((minutes) => minutes === preferences.maxMinutes) ?? DEFAULT_MENU_PREFERENCES.maxMinutes,
      maxDifficulty: (Object.keys(MENU_DIFFICULTY) as MenuPreferences['maxDifficulty'][])
        .find((difficulty) => difficulty === preferences.maxDifficulty) ?? DEFAULT_MENU_PREFERENCES.maxDifficulty,
    },
    excludedRecipeIds: Array.isArray(saved.excludedRecipeIds) ? [...new Set(saved.excludedRecipeIds.filter(isEntityId))] : [],
    menuEntries,
    menuWeek,
    legacyMenuWeek,
    savedMenuWeeks,
    hasInitializedPlan,
    recipeSubstitutions,
  };
}
