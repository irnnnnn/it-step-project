import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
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

export type PlannerStepId =
  | 'supermarket'
  | 'diners'
  | 'schedule'
  | 'kitchen'
  | 'diet'
  | 'vibes'
  | 'allergies'
  | 'dislikes'
  | 'pantry'
  | 'budget'
  | 'summary';

interface PlannerContextValue {
  activeStep: PlannerStepId;
  setActiveStep: React.Dispatch<React.SetStateAction<PlannerStepId>>;
  hasReachedSummary: boolean;
  markSummaryReached: () => void;
  diners: DinersState;
  setDiners: React.Dispatch<React.SetStateAction<DinersState>>;
  selectedMeals: MealTypeId[];
  setSelectedMeals: React.Dispatch<React.SetStateAction<MealTypeId[]>>;
  selectedDays: WeekDayId[];
  setSelectedDays: React.Dispatch<React.SetStateAction<WeekDayId[]>>;
  selectedAppliances: KitchenApplianceId[];
  setSelectedAppliances: React.Dispatch<
    React.SetStateAction<KitchenApplianceId[]>
  >;
  selectedDiet: DietStyleId;
  setSelectedDiet: React.Dispatch<React.SetStateAction<DietStyleId>>;
  selectedVibes: RecipeVibeId[];
  setSelectedVibes: React.Dispatch<React.SetStateAction<RecipeVibeId[]>>;
  selectedAllergens: AllergenId[];
  setSelectedAllergens: React.Dispatch<React.SetStateAction<AllergenId[]>>;
  selectedDislikes: DislikedFoodId[];
  setSelectedDislikes: React.Dispatch<React.SetStateAction<DislikedFoodId[]>>;
  weeklyBudget: number;
  setWeeklyBudget: React.Dispatch<React.SetStateAction<number>>;
  plannedRecipeIds: string[];
  setPlannedRecipeIds: React.Dispatch<React.SetStateAction<string[]>>;
  hasInitializedPlan: boolean;
  setHasInitializedPlan: React.Dispatch<React.SetStateAction<boolean>>;
  resetPlanner: () => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [activeStep, setActiveStepState] =
    useState<PlannerStepId>('supermarket');
  const [hasReachedSummary, setHasReachedSummary] = useState(false);

  const [diners, setDiners] = useState<DinersState>({ adults: 2, children: 0 });
  const [selectedMeals, setSelectedMeals] = useState<MealTypeId[]>([
    'lunch',
    'dinner',
  ]);
  const [selectedDays, setSelectedDays] = useState<WeekDayId[]>([
    'mon',
    'wed',
    'fri',
  ]);
  const [selectedAppliances, setSelectedAppliances] = useState<
    KitchenApplianceId[]
  >(['stove', 'oven']);
  const [selectedDiet, setSelectedDiet] = useState<DietStyleId>('no_limits');
  const [selectedVibes, setSelectedVibes] = useState<RecipeVibeId[]>([
    'home_classic',
  ]);
  const [selectedAllergens, setSelectedAllergens] = useState<AllergenId[]>([]);
  const [selectedDislikes, setSelectedDislikes] = useState<DislikedFoodId[]>(
    []
  );
  const [weeklyBudget, setWeeklyBudget] = useState<number>(3500);
  const [plannedRecipeIds, setPlannedRecipeIds] = useState<string[]>([]);
  const [hasInitializedPlan, setHasInitializedPlan] = useState(false);

  const setActiveStep = useCallback<
    React.Dispatch<React.SetStateAction<PlannerStepId>>
  >((next) => {
    setActiveStepState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved === 'summary') {
        setHasReachedSummary(true);
      }
      return resolved;
    });
  }, []);

  const markSummaryReached = useCallback(() => {
    setHasReachedSummary(true);
  }, []);

  const resetPlanner = useCallback(() => {
    setActiveStepState('supermarket');
    setHasReachedSummary(false);
    setHasInitializedPlan(false);
    setPlannedRecipeIds([]);
  }, []);

  const value = useMemo<PlannerContextValue>(
    () => ({
      activeStep,
      setActiveStep,
      hasReachedSummary,
      markSummaryReached,
      diners,
      setDiners,
      selectedMeals,
      setSelectedMeals,
      selectedDays,
      setSelectedDays,
      selectedAppliances,
      setSelectedAppliances,
      selectedDiet,
      setSelectedDiet,
      selectedVibes,
      setSelectedVibes,
      selectedAllergens,
      setSelectedAllergens,
      selectedDislikes,
      setSelectedDislikes,
      weeklyBudget,
      setWeeklyBudget,
      plannedRecipeIds,
      setPlannedRecipeIds,
      hasInitializedPlan,
      setHasInitializedPlan,
      resetPlanner,
    }),
    [
      activeStep,
      setActiveStep,
      hasReachedSummary,
      markSummaryReached,
      diners,
      selectedMeals,
      selectedDays,
      selectedAppliances,
      selectedDiet,
      selectedVibes,
      selectedAllergens,
      selectedDislikes,
      weeklyBudget,
      plannedRecipeIds,
      hasInitializedPlan,
      resetPlanner,
    ]
  );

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
