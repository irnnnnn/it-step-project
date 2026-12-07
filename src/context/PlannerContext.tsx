import { isBoundedInteger, isEntityId, isServingCount, MAX_INGREDIENTS } from '@/src/lib/domainValidation';
import {
  createContext,
  useContext,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  BUDGET_MAX,
  BUDGET_MIN,
  COMMON_DISLIKES,
  DIET_STYLES,
  KITCHEN_APPLIANCES,
  MAJOR_ALLERGENS,
  MAX_DINERS_PER_GROUP,
  MEAL_OPTIONS,
  PLANNER_STEPS,
  RECIPE_VIBES,
  WEEK_DAYS,
  type PlannerStepId,
} from '@/src/data/planner';
import { asRecord, readIds, readInteger, userStorage } from '@/src/lib/localStorage';
import { useStoredUserState } from '@/src/context/useStoredUserState';
import { getPlannedServings } from '@/src/lib/groceryRequirements';
import { canUseLeftover, migrateFlatMenu, restoreMenuEntries, updateMenuDraft, type MenuEntry, type MenuEntryDraft } from '@/src/lib/mealPlan';
import { DEFAULT_MENU_PREFERENCES, MENU_MODES, MENU_DIFFICULTY, MENU_TIME_LIMITS, type MenuPreferences } from '@/src/lib/menuPreferences';
import { copyPreviousMenu, currentMenuWeek, isMenuWeek, shiftMenuWeek } from '@/src/lib/menuWeeks';
import { getCookedMenuBatches, newInventoryId } from '@/src/lib/inventoryTransactions';
import { CART_STORAGE_KEY, readCart } from '@/src/lib/cartStorage';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import { restoreRecipeSubstitutions, restoreSubstitutionChoices, substitutionsByRecipe, type SavedRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
import type {
  AllergenId,
  DietStyleId,
  DinersState,
  DislikedFoodId,
  KitchenApplianceId,
  MealTypeId,
  RecipeVibeId,
  WeekDayId,
} from '@/src/types/supermarket';

export type { PlannerStepId };

interface PlannerState {
  activeStep: PlannerStepId;
  hasReachedSummary: boolean;
  diners: DinersState;
  selectedMeals: MealTypeId[];
  selectedDays: WeekDayId[];
  selectedAppliances: KitchenApplianceId[];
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

type PlannerSetter<K extends keyof PlannerState> = Dispatch<SetStateAction<PlannerState[K]>>;

interface PlannerContextValue extends PlannerState {
  recipeRestrictions: RecipeRestrictions;
  readPlan: () => Pick<PlannerState, 'menuEntries' | 'menuWeek' | 'legacyMenuWeek' | 'usePantryForPlan'> & { recipeRestrictions: RecipeRestrictions } | null;
  setActiveStep: PlannerSetter<'activeStep'>;
  markSummaryReached: () => void;
  setDiners: PlannerSetter<'diners'>;
  setSelectedMeals: PlannerSetter<'selectedMeals'>;
  setSelectedDays: PlannerSetter<'selectedDays'>;
  setSelectedAppliances: PlannerSetter<'selectedAppliances'>;
  setSelectedDiet: PlannerSetter<'selectedDiet'>;
  setSelectedVibes: PlannerSetter<'selectedVibes'>;
  setSelectedAllergens: PlannerSetter<'selectedAllergens'>;
  setSelectedDislikes: PlannerSetter<'selectedDislikes'>;
  setWeeklyBudget: PlannerSetter<'weeklyBudget'>;
  setMenuPreferences: PlannerSetter<'menuPreferences'>;
  excludeMenuDish: (id: string) => void;
  clearMenuExclusions: () => void;
  confirmPantryForPlan: (usePantry: boolean) => void;
  updateMenu: PlannerSetter<'menuEntries'>;
  selectMenuWeek: (week: string) => void;
  copyPreviousWeek: () => Promise<boolean>;
  saveMenuEntry: (draft: MenuEntryDraft) => void;
  setRecipeSubstitution: (recipeId: string, index: number, ruleId: string | null) => void;
  setMenuSubstitutions: (entryId: string, update: (choices: NonNullable<MenuEntry['substitutions']>) => NonNullable<MenuEntry['substitutions']>) => void;
  requestAutoFill: () => void;
  resetPlanner: () => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);
const PLANNER_STORAGE_KEY = 'smakota-planner';
const ENTRY_SUBSTITUTIONS_VERSION = 3;
const PLANNER_STORAGE_VERSION = 4;
const PLANNER_READ_VERSIONS = [1, 2, ENTRY_SUBSTITUTIONS_VERSION, PLANNER_STORAGE_VERSION];
const DEFAULT_APPLIANCES: KitchenApplianceId[] = ['stove', 'oven'];
const KITCHEN_STEP_INDEX = PLANNER_STEPS.findIndex(({ id }) => id === 'kitchen');

function restorePlanner(saved: Record<string, unknown>, version = PLANNER_STORAGE_VERSION): PlannerState {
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
  const selectedAppliances = readIds(saved.selectedAppliances, KITCHEN_APPLIANCES, DEFAULT_APPLIANCES);
  const progressedPastKitchen = PLANNER_STEPS.findIndex(({ id }) => id === activeStep) > KITCHEN_STEP_INDEX;
  const hasSelectedAppliances = typeof saved.hasSelectedAppliances === 'boolean'
    ? saved.hasSelectedAppliances
    : progressedPastKitchen || saved.hasReachedSummary === true || (isLegacyPlan && hasInitializedPlan) ||
      selectedAppliances.length !== DEFAULT_APPLIANCES.length ||
      selectedAppliances.some((id) => !DEFAULT_APPLIANCES.includes(id));

  const preferences = asRecord(saved.menuPreferences);
  const legacyMenuWeek = isMenuWeek(saved.legacyMenuWeek) ? saved.legacyMenuWeek
    : isMenuWeek(saved.menuWeek) ? saved.menuWeek : currentMenuWeek();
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

const schema = {
  key: PLANNER_STORAGE_KEY, version: PLANNER_STORAGE_VERSION, versions: PLANNER_READ_VERSIONS, restore: restorePlanner,
};

function getRestrictions({ selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances }: PlannerState): RecipeRestrictions {
  return { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances: hasSelectedAppliances ? selectedAppliances : undefined };
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, persist, latest] = useStoredUserState(schema);
  const readPlan = useMemo(() => () => {
    const saved = latest();
    return saved ? { menuEntries: saved.menuEntries, menuWeek: saved.menuWeek, legacyMenuWeek: saved.legacyMenuWeek,
      usePantryForPlan: saved.usePantryForPlan, recipeRestrictions: getRestrictions(saved) } : null;
  }, [latest]);
  const actions = useMemo<Omit<PlannerContextValue, keyof PlannerState | 'recipeRestrictions' | 'readPlan'>>(() => {
    const setState: Dispatch<SetStateAction<PlannerState>> = (next) => {
      void persist((prev) => typeof next === 'function' ? next(prev) : next);
    };
    function setter<K extends keyof PlannerState>(key: K): PlannerSetter<K> {
      return (next) => setState((prev) => ({
        ...prev,
        [key]: typeof next === 'function' ? next(prev[key]) : next,
      }));
    }

    const setActiveStep: PlannerSetter<'activeStep'> = (next) => {
      setState((prev) => {
        const activeStep = typeof next === 'function' ? next(prev.activeStep) : next;
        const leavingKitchen = prev.activeStep === 'kitchen' &&
          PLANNER_STEPS.findIndex(({ id }) => id === activeStep) > KITCHEN_STEP_INDEX;
        return {
          ...prev,
          activeStep,
          hasReachedSummary: prev.hasReachedSummary || activeStep === 'summary',
          hasSelectedAppliances: prev.hasSelectedAppliances || leavingKitchen,
        };
      });
    };

    const setSelectedAppliances: PlannerSetter<'selectedAppliances'> = (next) => {
      setState((prev) => ({
        ...prev,
        selectedAppliances: typeof next === 'function' ? next(prev.selectedAppliances) : next,
        hasSelectedAppliances: true,
      }));
    };

    const updateMenu: PlannerSetter<'menuEntries'> = (next) => setState((prev) => prev.menuWeek !== state.menuWeek ? prev : ({
      ...prev,
      menuEntries: typeof next === 'function' ? next(prev.menuEntries) : next,
      hasInitializedPlan: true,
    }));

    return {
      setActiveStep,
      markSummaryReached: () => setState((prev) => prev.hasReachedSummary ? prev : { ...prev, hasReachedSummary: true }),
      setDiners: setter('diners'),
      setSelectedMeals: setter('selectedMeals'),
      setSelectedDays: setter('selectedDays'),
      setSelectedAppliances,
      setSelectedDiet: setter('selectedDiet'),
      setSelectedVibes: setter('selectedVibes'),
      setSelectedAllergens: setter('selectedAllergens'),
      setSelectedDislikes: setter('selectedDislikes'),
      setWeeklyBudget: setter('weeklyBudget'),
      setMenuPreferences: setter('menuPreferences'),
      excludeMenuDish: (id) => setState((prev) => {
        if (prev.menuWeek !== state.menuWeek) return prev;
        const entry = prev.menuEntries.find((item) => item.id === id);
        if (!entry) return prev;
        return { ...prev, excludedRecipeIds: [...new Set([...prev.excludedRecipeIds, entry.recipeId])],
          menuEntries: prev.menuEntries.filter((item) => item.id !== id), hasInitializedPlan: true };
      }),
      clearMenuExclusions: () => setState((prev) => ({ ...prev, excludedRecipeIds: [] })),
      confirmPantryForPlan: (usePantryForPlan: boolean) => setState((prev) => ({ ...prev, usePantryForPlan, activeStep: 'budget' })),
      updateMenu,
      selectMenuWeek: (week) => {
        if (!isMenuWeek(week)) return;
        setState((prev) => {
          if (prev.menuWeek === week) return prev;
          const savedMenuWeeks = { ...prev.savedMenuWeeks };
          const target = savedMenuWeeks[week];
          delete savedMenuWeeks[week];
          if (prev.hasInitializedPlan || prev.menuEntries.length) {
            savedMenuWeeks[prev.menuWeek] = { entries: prev.menuEntries, initialized: prev.hasInitializedPlan };
          }
          return { ...prev, savedMenuWeeks, menuWeek: week, menuEntries: target?.entries ?? [], hasInitializedPlan: target?.initialized ?? false };
        });
      },
      copyPreviousWeek: async () => {
        let copied: MenuEntry[] | undefined;
        const saved = await persist((prev) => {
          if (prev.menuWeek !== state.menuWeek) return prev;
          const previous = prev.savedMenuWeeks[shiftMenuWeek(prev.menuWeek, -1)]?.entries ?? [];
          const next = copyPreviousMenu(previous, prev.menuEntries, newInventoryId);
          if (next === prev.menuEntries) return prev;
          copied = next;
          return { ...prev, menuEntries: next, hasInitializedPlan: true };
        });
        return saved.menuEntries === copied;
      },
      requestAutoFill: () => setState((prev) => prev.menuWeek === state.menuWeek ? { ...prev, hasInitializedPlan: false } : prev),
      saveMenuEntry: (draft: MenuEntryDraft) => {
        if (!isEntityId(draft.recipeId) || !isServingCount(draft.servings) ||
            !WEEK_DAYS.some(({ id }) => id === draft.day) || !MEAL_OPTIONS.some(({ id }) => id === draft.meal)) return;
        const id = draft.id ?? (globalThis.crypto?.randomUUID?.() ?? `meal-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        setState((previous) => {
          if (previous.menuWeek !== state.menuWeek) return previous;
          const existing = previous.menuEntries.find((entry) => entry.id === draft.id);
          if (draft.id && !existing) return previous;
          const cart = userStorage.read(CART_STORAGE_KEY);
          const cooked = cart.ok ? getCookedMenuBatches(readCart(cart.value).cookingHistory, previous.menuWeek, previous.legacyMenuWeek) : undefined;
          if (existing && cooked?.get(existing.id)?.recipeId === existing.recipeId) return previous;
          const choices = draft.substitutions ?? (existing?.recipeId === draft.recipeId ? existing.substitutions : undefined) ??
            previous.recipeSubstitutions[draft.recipeId];
          const source = draft.leftoverOf ? previous.menuEntries.find((item) => item.id === draft.leftoverOf) : undefined;
          if (draft.leftoverOf) {
            if (!source || !canUseLeftover(source, draft)) return previous;
            const otherPortions = previous.menuEntries.reduce((sum, item) =>
              sum + (item.id !== draft.id && item.leftoverOf === source.id && canUseLeftover(source, item) ? item.servings : 0), 0);
            const total = source.servings + otherPortions + draft.servings;
            const prepared = cooked?.get(source.id);
            if (!isServingCount(total) || (prepared?.recipeId === source.recipeId && total > prepared.servings)) return previous;
          }
          const menuEntries = updateMenuDraft(previous.menuEntries, {
            ...draft, pinned: existing?.pinned ?? draft.pinned, substitutions: restoreSubstitutionChoices(draft.recipeId, choices),
          }, id);
          return { ...previous, menuEntries, hasInitializedPlan: true };
        });
      },
      setMenuSubstitutions: (entryId, update) => updateMenu((entries) => entries.map((entry) => entry.id === entryId
        ? { ...entry, substitutions: restoreSubstitutionChoices(entry.recipeId, update(entry.substitutions ?? {})) } : entry)),
      setRecipeSubstitution: (recipeId: string, index: number, ruleId: string | null) => {
        if (!isBoundedInteger(index, 0, MAX_INGREDIENTS - 1) || !substitutionsByRecipe.get(recipeId)?.some((rule) => !ruleId || rule.id === ruleId)) return;
        setState((previous) => {
          const choices = { ...previous.recipeSubstitutions[recipeId] };
          if (ruleId) choices[index] = ruleId;
          else delete choices[index];
          const next = { ...previous.recipeSubstitutions };
          if (Object.keys(choices).length) next[recipeId] = choices;
          else delete next[recipeId];
          return { ...previous, recipeSubstitutions: next };
        });
      },
      resetPlanner: () => setState((prev) => ({ ...restorePlanner({}), menuWeek: prev.menuWeek,
        legacyMenuWeek: prev.legacyMenuWeek, savedMenuWeeks: prev.savedMenuWeeks })),
    };
  }, [persist, state.menuWeek]);

  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances } = state;
  const recipeRestrictions = useMemo<RecipeRestrictions>(() => ({
    selectedAllergens, selectedDislikes, selectedDiet,
    selectedAppliances: hasSelectedAppliances ? selectedAppliances : undefined,
  }), [selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances]);
  const value = useMemo<PlannerContextValue>(() => ({ ...state, ...actions, recipeRestrictions, readPlan }), [state, actions, recipeRestrictions, readPlan]);

  return (
    <PlannerContext.Provider value={value}>{children}</PlannerContext.Provider>
  );
}

export function usePlanner() {
  const ctx = useContext(PlannerContext);
  if (!ctx) {
    throw new Error('usePlanner must be used within PlannerProvider');
  }
  return ctx;
}
