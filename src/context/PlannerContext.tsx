import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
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
import { asRecord, isCompatibleStoredState, readIds, readInteger, readLocalValue, readStoredState, writeStoredState } from '@/src/lib/localStorage';
import { getPlannedServings } from '@/src/lib/groceryRequirements';
import { migrateFlatMenu, restoreMenuEntries, type MenuEntry, type MenuEntryDraft } from '@/src/lib/mealPlan';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import { restoreRecipeSubstitutions, substitutionsByRecipe, type SavedRecipeSubstitutions } from '@/src/lib/recipeSubstitutions';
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
  menuEntries: MenuEntry[];
  hasInitializedPlan: boolean;
  recipeSubstitutions: SavedRecipeSubstitutions;
}

type PlannerSetter<K extends keyof PlannerState> = Dispatch<SetStateAction<PlannerState[K]>>;

interface PlannerContextValue extends PlannerState {
  recipeRestrictions: RecipeRestrictions;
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
  confirmPantryForPlan: (usePantry: boolean) => void;
  updateMenu: PlannerSetter<'menuEntries'>;
  saveMenuEntry: (draft: MenuEntryDraft) => void;
  setRecipeSubstitution: (recipeId: string, index: number, ruleId: string | null) => void;
  requestAutoFill: () => void;
  resetPlanner: () => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);
const PLANNER_STORAGE_KEY = 'smakota-planner';
const PLANNER_STORAGE_VERSION = 2;
const PLANNER_READ_VERSIONS = [1, PLANNER_STORAGE_VERSION];
const DEFAULT_APPLIANCES: KitchenApplianceId[] = ['stove', 'oven'];
const KITCHEN_STEP_INDEX = PLANNER_STEPS.findIndex(({ id }) => id === 'kitchen');

function restorePlanner(saved: Record<string, unknown>): PlannerState {
  const savedDiners = asRecord(saved.diners);
  const diners = {
    adults: readInteger(savedDiners.adults, 0, MAX_DINERS_PER_GROUP) ?? 2,
    children: readInteger(savedDiners.children, 0, MAX_DINERS_PER_GROUP) ?? 0,
  };
  const selectedMeals = readIds(saved.selectedMeals, MEAL_OPTIONS, ['lunch', 'dinner']);
  const selectedDays = readIds(saved.selectedDays, WEEK_DAYS, ['mon', 'wed', 'fri']);
  const activeStep = PLANNER_STEPS.find(({ id }) => id === saved.activeStep)?.id ?? 'supermarket';
  const isLegacyPlan = saved.menuEntries === undefined;
  const menuEntries = isLegacyPlan
    ? migrateFlatMenu(saved.plannedRecipeIds, selectedDays, selectedMeals, getPlannedServings(diners))
    : restoreMenuEntries(saved.menuEntries);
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
    menuEntries,
    hasInitializedPlan,
    recipeSubstitutions: restoreRecipeSubstitutions(saved.recipeSubstitutions),
  };
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState(() => restorePlanner(readStoredState(PLANNER_STORAGE_KEY, PLANNER_READ_VERSIONS)));

  const initial = useRef(state);
  useEffect(() => {
    const raw = readLocalValue(PLANNER_STORAGE_KEY);
    if (state !== initial.current && isCompatibleStoredState(raw, PLANNER_READ_VERSIONS)) {
      writeStoredState(PLANNER_STORAGE_KEY, state, PLANNER_STORAGE_VERSION);
    }
  }, [state]);

  const actions = useMemo(() => {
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

    const updateMenu: PlannerSetter<'menuEntries'> = (next) => setState((prev) => ({
      ...prev,
      menuEntries: typeof next === 'function' ? next(prev.menuEntries) : next,
      hasInitializedPlan: true,
    }));

    return {
      setActiveStep,
      markSummaryReached: () => setState((prev) => ({ ...prev, hasReachedSummary: true })),
      setDiners: setter('diners'),
      setSelectedMeals: setter('selectedMeals'),
      setSelectedDays: setter('selectedDays'),
      setSelectedAppliances,
      setSelectedDiet: setter('selectedDiet'),
      setSelectedVibes: setter('selectedVibes'),
      setSelectedAllergens: setter('selectedAllergens'),
      setSelectedDislikes: setter('selectedDislikes'),
      setWeeklyBudget: setter('weeklyBudget'),
      confirmPantryForPlan: (usePantryForPlan: boolean) => setState((prev) => ({ ...prev, usePantryForPlan, activeStep: 'budget' })),
      updateMenu,
      requestAutoFill: () => setState((prev) => ({ ...prev, hasInitializedPlan: false })),
      saveMenuEntry: (draft: MenuEntryDraft) => {
        const id = draft.id ?? (globalThis.crypto?.randomUUID?.() ?? `meal-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        const entry: MenuEntry = { ...draft, id, source: 'manual' };
        updateMenu((entries) => draft.id ? entries.map((item) => item.id === id ? entry : item) : [...entries, entry]);
      },
      setRecipeSubstitution: (recipeId: string, index: number, ruleId: string | null) => {
        if (!Number.isSafeInteger(index) || index < 0 || !substitutionsByRecipe.get(recipeId)?.some((rule) => !ruleId || rule.id === ruleId)) return;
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
      resetPlanner: () => setState(restorePlanner({})),
    };
  }, []);

  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances } = state;
  const recipeRestrictions = useMemo<RecipeRestrictions>(() => ({
    selectedAllergens, selectedDislikes, selectedDiet,
    selectedAppliances: hasSelectedAppliances ? selectedAppliances : undefined,
  }), [selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances]);
  const value = useMemo<PlannerContextValue>(() => ({ ...state, ...actions, recipeRestrictions }), [state, actions, recipeRestrictions]);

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
