import {
  createContext,
  useContext,
  useEffect,
  useMemo,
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
import { asRecord, readIds, readInteger, readStoredState, writeStoredState } from '@/src/lib/localStorage';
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
  selectedDiet: DietStyleId;
  selectedVibes: RecipeVibeId[];
  selectedAllergens: AllergenId[];
  selectedDislikes: DislikedFoodId[];
  weeklyBudget: number;
  plannedRecipeIds: string[];
  hasInitializedPlan: boolean;
}

type PlannerSetter<K extends keyof PlannerState> = Dispatch<SetStateAction<PlannerState[K]>>;

interface PlannerContextValue extends PlannerState {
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
  setPlannedRecipeIds: PlannerSetter<'plannedRecipeIds'>;
  setHasInitializedPlan: PlannerSetter<'hasInitializedPlan'>;
  resetPlanner: () => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);
const PLANNER_STORAGE_KEY = 'smakota-planner';

function restorePlanner(): PlannerState {
  const saved = readStoredState(PLANNER_STORAGE_KEY);
  const diners = asRecord(saved.diners);
  const activeStep = PLANNER_STEPS.find(({ id }) => id === saved.activeStep)?.id ?? 'supermarket';
  // The summary checks these IDs against the current recipe catalog when it loads.
  const plannedRecipeIds: string[] = Array.isArray(saved.plannedRecipeIds)
    ? [...new Set(saved.plannedRecipeIds.filter((id) => typeof id === 'string' && id.trim() !== ''))]
    : [];
  const hasInitializedPlan = typeof saved.hasInitializedPlan === 'boolean'
    ? saved.hasInitializedPlan
    : plannedRecipeIds.length > 0 || activeStep === 'summary';

  return {
    activeStep,
    hasReachedSummary: saved.hasReachedSummary === true || activeStep === 'summary' || hasInitializedPlan,
    diners: {
      adults: readInteger(diners.adults, 0, MAX_DINERS_PER_GROUP) ?? 2,
      children: readInteger(diners.children, 0, MAX_DINERS_PER_GROUP) ?? 0,
    },
    selectedMeals: readIds(saved.selectedMeals, MEAL_OPTIONS, ['lunch', 'dinner']),
    selectedDays: readIds(saved.selectedDays, WEEK_DAYS, ['mon', 'wed', 'fri']),
    selectedAppliances: readIds(saved.selectedAppliances, KITCHEN_APPLIANCES, ['stove', 'oven']),
    selectedDiet: DIET_STYLES.find(({ id }) => id === saved.selectedDiet)?.id ?? 'no_limits',
    selectedVibes: readIds(saved.selectedVibes, RECIPE_VIBES, ['home_classic']),
    selectedAllergens: readIds(saved.selectedAllergens, MAJOR_ALLERGENS, []),
    selectedDislikes: readIds(saved.selectedDislikes, COMMON_DISLIKES, []),
    weeklyBudget: readInteger(saved.weeklyBudget, BUDGET_MIN, BUDGET_MAX) ?? 3500,
    plannedRecipeIds,
    hasInitializedPlan,
  };
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState(restorePlanner);

  useEffect(() => {
    writeStoredState(PLANNER_STORAGE_KEY, state);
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
        return { ...prev, activeStep, hasReachedSummary: prev.hasReachedSummary || activeStep === 'summary' };
      });
    };

    return {
      setActiveStep,
      markSummaryReached: () => setState((prev) => ({ ...prev, hasReachedSummary: true })),
      setDiners: setter('diners'),
      setSelectedMeals: setter('selectedMeals'),
      setSelectedDays: setter('selectedDays'),
      setSelectedAppliances: setter('selectedAppliances'),
      setSelectedDiet: setter('selectedDiet'),
      setSelectedVibes: setter('selectedVibes'),
      setSelectedAllergens: setter('selectedAllergens'),
      setSelectedDislikes: setter('selectedDislikes'),
      setWeeklyBudget: setter('weeklyBudget'),
      setPlannedRecipeIds: setter('plannedRecipeIds'),
      setHasInitializedPlan: setter('hasInitializedPlan'),
      resetPlanner: () => setState((prev) => ({
        ...prev,
        activeStep: 'supermarket',
        hasReachedSummary: false,
        hasInitializedPlan: false,
        plannedRecipeIds: [],
      })),
    };
  }, []);

  const value = useMemo<PlannerContextValue>(() => ({ ...state, ...actions }), [state, actions]);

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
