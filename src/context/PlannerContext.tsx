import { isBoundedInteger, isEntityId, isServingCount, MAX_INGREDIENTS } from '@/src/lib/domainValidation';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { activeAppliances, MEAL_OPTIONS, PLANNER_STEPS, WEEK_DAYS, type PlannerStepId } from '@/src/data/planner';
import { usePersonalization } from './PersonalizationContext';
import { accountRecipeRestrictions, applyAccountMenuDefaults } from '@/src/lib/accountPlanning';
import { getPlannedServings } from '@/src/lib/groceryRequirements';
import { useUserDataScope } from './UserDataScope';
import { useStoredUserState } from '@/src/context/useStoredUserState';
import { canUseLeftover, restoreMenuEntries, updateMenuDraft, type MenuEntry, type MenuEntryDraft } from '@/src/lib/mealPlan';
import { copyPreviousMenu, isMenuWeek, menuDate, shiftMenuWeek } from '@/src/lib/menuWeeks';
import { pantryDate } from '@/src/lib/pantryDetails';
import { canPlanPreparedOn, isUsableOn, plannedPreparedMeals, plannerWeeks, preparedDishIdFromRef, remainingServings, reservedServings } from '@/src/lib/preparedDishes';
import { getCookedMenuBatches, newInventoryId } from '@/src/lib/inventoryTransactions';
import { CART_STORAGE_KEY, readCart } from '@/src/lib/cartStorage';
import type { KitchenApplianceId } from '@/src/types/supermarket';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import { restoreSubstitutionChoices, substitutionsByRecipe } from '@/src/lib/recipeSubstitutions';
import { KITCHEN_STEP_INDEX, PLANNER_READ_VERSIONS, PLANNER_STORAGE_KEY, PLANNER_STORAGE_VERSION,
  restorePlanner, type PlannerState } from '@/src/lib/plannerStorage';

export type { PlannerStepId };

type PlannerSetter<K extends keyof PlannerState> = Dispatch<SetStateAction<PlannerState[K]>>;

interface PlannerContextValue extends Omit<PlannerState, 'selectedAppliances'> {
  selectedAppliances: KitchenApplianceId[];
  recipeRestrictions: RecipeRestrictions;
  plannedServings: number;
  hasSavedPlanner: boolean;
  readPlan: () => Pick<PlannerState, 'menuEntries' | 'menuWeek' | 'legacyMenuWeek' | 'usePantryForPlan'> & { recipeRestrictions: RecipeRestrictions } | null;
  setActiveStep: (step: PlannerStepId, fromStep?: PlannerStepId) => Promise<PlannerState>;
  markSummaryReached: () => void;
  setDiners: PlannerSetter<'diners'>;
  setSelectedMeals: PlannerSetter<'selectedMeals'>;
  setSelectedDays: PlannerSetter<'selectedDays'>;
  setSelectedAppliances: Dispatch<SetStateAction<KitchenApplianceId[]>>;
  setSelectedDiet: PlannerSetter<'selectedDiet'>;
  setSelectedVibes: PlannerSetter<'selectedVibes'>;
  setSelectedAllergens: PlannerSetter<'selectedAllergens'>;
  setSelectedDislikes: PlannerSetter<'selectedDislikes'>;
  setWeeklyBudget: PlannerSetter<'weeklyBudget'>;
  setMenuPreferences: PlannerSetter<'menuPreferences'>;
  removeMenuDish: (id: string, exclude: boolean) => Promise<MenuRemovalResult>;
  undoMenuRemoval: (removed: RemovedMenuDish) => Promise<boolean>;
  clearMenuExclusions: () => void;
  confirmPantryForPlan: (usePantry: boolean) => Promise<PlannerState>;
  updateMenu: PlannerSetter<'menuEntries'>;
  commitGeneratedMenu: (expected: MenuEntry[], generated: MenuEntry[], confirmedBudget?: number) => Promise<boolean>;
  selectMenuWeek: (week: string) => void;
  copyPreviousWeek: () => Promise<boolean>;
  saveMenuEntry: (draft: MenuEntryDraft) => Promise<boolean>;
  setRecipeSubstitution: (recipeId: string, index: number, ruleId: string | null) => void;
  setMenuSubstitutions: (entryId: string, update: (choices: NonNullable<MenuEntry['substitutions']>) => NonNullable<MenuEntry['substitutions']>) => void;
  requestAutoFill: () => void;
  resetPlanner: () => Promise<PlannerState>;
}

export type RemovedMenuDish = { week: string; entry: MenuEntry; index: number };
type MenuRemovalResult = { status: 'removed'; dish: RemovedMenuDish } | { status: 'has-dependents' | 'failed' };

const PlannerContext = createContext<PlannerContextValue | null>(null);
const schema = {
  key: PLANNER_STORAGE_KEY, version: PLANNER_STORAGE_VERSION, versions: PLANNER_READ_VERSIONS, restore: restorePlanner,
};

function getRestrictions({ selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances }: PlannerState): RecipeRestrictions {
  return { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances: hasSelectedAppliances ? activeAppliances(selectedAppliances) : undefined };
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, persist, latest, hasSavedPlanner] = useStoredUserState(schema);
  const [pendingNavigation, setPendingNavigation] = useState<{ step: PlannerStepId }>();
  const { enabled, food, goals, household, shopping } = usePersonalization();

  useEffect(() => {
    if (!enabled) return;
    void persist((previous) => {
      if (previous.menuEntries.length || previous.hasInitializedPlan || previous.activeStep !== 'supermarket') return previous;
      const next = applyAccountMenuDefaults(previous, food, household, shopping, goals.goal);
      return JSON.stringify(next) === JSON.stringify(previous) ? previous : next;
    });
  }, [enabled, food, goals.goal, household, shopping, persist]);

  const readPlan = useMemo(() => () => {
    const saved = latest();
    return saved ? { menuEntries: saved.menuEntries, menuWeek: saved.menuWeek, legacyMenuWeek: saved.legacyMenuWeek,
      usePantryForPlan: saved.usePantryForPlan, recipeRestrictions: enabled ? accountRecipeRestrictions(getRestrictions(saved), food) : getRestrictions(saved) } : null;
  }, [latest, enabled, food]);
  const { keyFor, storage } = useUserDataScope();
  const cartKey = keyFor(CART_STORAGE_KEY);
  const actions = useMemo<Omit<PlannerContextValue, keyof PlannerState | 'recipeRestrictions' | 'readPlan' | 'plannedServings' | 'hasSavedPlanner'>>(() => {
    const setState: Dispatch<SetStateAction<PlannerState>> = (next) => {
      void persist((prev) => typeof next === 'function' ? next(prev) : next);
    };
    function setter<K extends keyof PlannerState>(key: K): PlannerSetter<K> {
      return (next) => setState((prev) => ({
        ...prev,
        [key]: typeof next === 'function' ? next(prev[key]) : next,
      }));
    }
    // Links to the wizard need the requested step on its first render, while
    // the existing IndexedDB guard serializes the write with other updates.
    const persistNavigation = (step: PlannerStepId, apply: (previous: PlannerState) => PlannerState) => {
      const navigation = { step };
      setPendingNavigation(navigation);
      return persist(apply).finally(() => {
        setPendingNavigation((pending) => pending === navigation ? undefined : pending);
      });
    };

    const setActiveStep: PlannerContextValue['setActiveStep'] = (activeStep, fromStep) => {
      const apply = (prev: PlannerState) => {
        const leavingKitchen = (fromStep ?? prev.activeStep) === 'kitchen' &&
          PLANNER_STEPS.findIndex(({ id }) => id === activeStep) > KITCHEN_STEP_INDEX;
        return {
          ...prev,
          activeStep,
          hasReachedSummary: prev.hasReachedSummary || activeStep === 'summary',
          hasSelectedAppliances: prev.hasSelectedAppliances || leavingKitchen,
        };
      };
      return fromStep ? persist(apply) : persistNavigation(activeStep, apply);
    };

    const setSelectedAppliances: PlannerContextValue['setSelectedAppliances'] = (next) => {
      setState((prev) => ({
        ...prev,
        selectedAppliances: typeof next === 'function' ? next(activeAppliances(prev.selectedAppliances)) : next,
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
      removeMenuDish: async (id, exclude) => {
        let removed: RemovedMenuDish | undefined;
        let remaining: MenuEntry[] | undefined;
        let hasDependents = false;
        const saved = await persist((prev) => {
          if (prev.menuWeek !== state.menuWeek) return prev;
          const index = prev.menuEntries.findIndex((entry) => entry.id === id);
          if (index < 0) return prev;
          hasDependents = prev.menuEntries.some(({ leftoverOf }) => leftoverOf === id);
          if (hasDependents) return prev;
          const entry = prev.menuEntries[index];
          removed = { week: prev.menuWeek, entry, index };
          remaining = prev.menuEntries.filter((entry) => entry.id !== id);
          return { ...prev, menuEntries: remaining, hasInitializedPlan: true,
            excludedRecipeIds: exclude ? [...new Set([...prev.excludedRecipeIds, entry.recipeId])] : prev.excludedRecipeIds };
        });
        if (removed && saved.menuEntries === remaining) return { status: 'removed', dish: removed };
        return { status: hasDependents ? 'has-dependents' : 'failed' };
      },
      undoMenuRemoval: async ({ week, entry, index }) => {
        const saved = await persist((prev) => {
          if (prev.menuWeek !== week || prev.menuEntries.some(({ id }) => id === entry.id)) return prev;
          const menuEntries = [...prev.menuEntries];
          menuEntries.splice(index, 0, entry);
          return { ...prev, menuEntries, hasInitializedPlan: true };
        }, false, undefined, { week, entryId: entry.id });
        return saved.menuWeek === week && saved.menuEntries.some(({ id }) => id === entry.id);
      },
      clearMenuExclusions: () => setState((prev) => ({ ...prev, excludedRecipeIds: [] })),
      confirmPantryForPlan: (usePantryForPlan: boolean) => persist((prev) => ({ ...prev, usePantryForPlan, activeStep: 'budget' })),
      updateMenu,
      commitGeneratedMenu: async (expected, generated, confirmedBudget) => {
        if (confirmedBudget !== undefined && !isBoundedInteger(confirmedBudget, 0, 15000)) return false;
        const before = JSON.stringify(restoreMenuEntries(expected));
        const saved = await persist((previous) => {
          if (previous.menuWeek !== state.menuWeek ||
              (confirmedBudget !== undefined && previous.weeklyBudget !== state.weeklyBudget) ||
              JSON.stringify(restoreMenuEntries(previous.menuEntries)) !== before) return previous;
          return { ...previous, menuEntries: generated, hasInitializedPlan: true, weeklyBudget: confirmedBudget ?? previous.weeklyBudget };
        });
        return saved.menuEntries === generated && saved.hasInitializedPlan;
      },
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
          const next = { ...prev, savedMenuWeeks, menuWeek: week, menuEntries: target?.entries ?? [], hasInitializedPlan: target?.initialized ?? false };
          return enabled && !target ? applyAccountMenuDefaults(next, food, household, shopping, goals.goal) : next;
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
      saveMenuEntry: async (draft: MenuEntryDraft) => {
        if (!isEntityId(draft.recipeId) || !isServingCount(draft.servings) ||
            !WEEK_DAYS.some(({ id }) => id === draft.day) || !MEAL_OPTIONS.some(({ id }) => id === draft.meal)) return false;
        const id = draft.id ?? (globalThis.crypto?.randomUUID?.() ?? `meal-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        let changed: MenuEntry[] | undefined;
        const saved = await persist((previous) => {
          if (previous.menuWeek !== state.menuWeek) return previous;
          const existing = previous.menuEntries.find((entry) => entry.id === draft.id);
          if (draft.id && !existing) return previous;
          const cart = storage.read(cartKey);
          const cooked = cart.ok ? getCookedMenuBatches(readCart(cart.value).cookingHistory, previous.menuWeek, previous.legacyMenuWeek) : undefined;
          if (existing && cooked?.get(existing.id)?.recipeId === existing.recipeId) return previous;
          const choices = draft.substitutions ?? (existing?.recipeId === draft.recipeId ? existing.substitutions : undefined) ??
            previous.recipeSubstitutions[draft.recipeId];
          const fromFridge = preparedDishIdFromRef(draft.leftoverOf) !== null;
          const source = draft.leftoverOf && !fromFridge ? previous.menuEntries.find((item) => item.id === draft.leftoverOf) : undefined;
          // Portions of a prepared dish: never more than are left after every other planned, uneaten meal, and only on usable days.
          if (fromFridge) {
            const stored = cart.ok ? readCart(cart.value) : null;
            const dish = stored?.preparedDishes.find(({ id: dishId }) => dishId === preparedDishIdFromRef(draft.leftoverOf));
            const day = menuDate(previous.menuWeek, draft.day).toISOString().slice(0, 10);
            const placed = !existing || existing.day !== draft.day || existing.leftoverOf !== draft.leftoverOf;
            if (!stored || !dish || !(placed ? canPlanPreparedOn(dish, day, pantryDate()) : isUsableOn(dish, day))) return previous;
            const weeks = plannerWeeks({ ...previous, menuEntries: previous.menuEntries.filter((item) => item.id !== draft.id) });
            const reserved = reservedServings(dish.id, plannedPreparedMeals(weeks), stored.preparedUses);
            if (remainingServings(dish, stored.preparedUses) - reserved < draft.servings) return previous;
          }
          if (draft.leftoverOf && !fromFridge) {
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
          changed = menuEntries;
          return { ...previous, menuEntries, hasInitializedPlan: true };
        });
        return changed !== undefined && saved.menuEntries === changed;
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
      resetPlanner: () => persistNavigation('supermarket', (prev) => {
        const next = { ...restorePlanner({}), menuWeek: prev.menuWeek,
          legacyMenuWeek: prev.legacyMenuWeek, savedMenuWeeks: prev.savedMenuWeeks };
        return enabled ? applyAccountMenuDefaults(next, food, household, shopping, goals.goal) : next;
      }),
    };
  }, [persist, state.menuWeek, state.weeklyBudget, cartKey, storage, enabled, food, goals.goal, household, shopping]);

  const { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances: storedAppliances, hasSelectedAppliances } = state;
  const selectedAppliances = useMemo(() => activeAppliances(storedAppliances), [storedAppliances]);
  const recipeRestrictions = useMemo<RecipeRestrictions>(() => {
    const current = { selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances: hasSelectedAppliances ? selectedAppliances : undefined };
    return enabled ? accountRecipeRestrictions(current, food) : current;
  }, [selectedAllergens, selectedDislikes, selectedDiet, selectedAppliances, hasSelectedAppliances, enabled, food]);
  const plannedServings = household.servings ?? getPlannedServings(state.diners);
  const value = useMemo<PlannerContextValue>(() => ({
    ...state, ...actions, activeStep: pendingNavigation?.step ?? state.activeStep,
    selectedAppliances, recipeRestrictions, readPlan, plannedServings, hasSavedPlanner: hasSavedPlanner || Boolean(pendingNavigation),
  }), [state, actions, pendingNavigation, selectedAppliances, recipeRestrictions, readPlan, plannedServings, hasSavedPlanner]);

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
