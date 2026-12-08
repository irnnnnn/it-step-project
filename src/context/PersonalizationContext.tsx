import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useStoredUserState } from './useStoredUserState';
import { PERSONAL_KEYS, RECENT_RECIPE_LIMIT } from '@/src/lib/accountOptions';
import { isUserPayload, type UserPayload } from '@/src/lib/firebase/userSchema';

type PersonalDocument = keyof typeof PERSONAL_KEYS;
type Update<C extends PersonalDocument> = (patch: Partial<UserPayload<C>>) => Promise<boolean>;

const defaults: { [C in PersonalDocument]: UserPayload<C> } = {
  profiles: { displayName: '' },
  foodPreferences: { favorites: [], avoidedIngredients: [], cuisines: [], disliked: [], allergens: [], diet: null, appliances: null, maxMinutes: null, maxDifficulty: null },
  nutritionGoals: { goal: null, kcal: null, proteinG: null, fatG: null, carbsG: null },
  householdDefaults: { adults: null, children: null, servings: null, mealsPerDay: null, meals: [], cookDays: null, useLeftovers: null },
  shoppingPreferences: { budget: null, store: null, priorities: [], mode: null },
  appPreferences: { systemTheme: false, recommendations: true, avatar: 'provider' },
  recipeActivity: { viewed: [] },
};
const versions = [1];

function usePersonalDocument<C extends PersonalDocument>(collection: C) {
  const schema = useMemo(() => ({
    key: PERSONAL_KEYS[collection], version: 1, versions,
    restore: (value: Record<string, unknown>) => isUserPayload(collection, value) ? value : defaults[collection],
  }), [collection]);
  return useStoredUserState(schema);
}

function usePatch<C extends PersonalDocument>(update: ReturnType<typeof usePersonalDocument<C>>[1]): Update<C> {
  return useCallback(async (patch) => {
    let expected: UserPayload<C> | undefined;
    const saved = await update((current) => (expected = { ...current, ...patch }));
    return saved === expected;
  }, [update]);
}

type Personalization = {
  enabled: boolean;
  profile: UserPayload<'profiles'>;
  food: UserPayload<'foodPreferences'>;
  goals: UserPayload<'nutritionGoals'>;
  household: UserPayload<'householdDefaults'>;
  shopping: UserPayload<'shoppingPreferences'>;
  app: UserPayload<'appPreferences'>;
  recent: readonly string[];
  patchProfile: Update<'profiles'>;
  patchFood: Update<'foodPreferences'>;
  patchGoals: Update<'nutritionGoals'>;
  patchHousehold: Update<'householdDefaults'>;
  patchShopping: Update<'shoppingPreferences'>;
  patchApp: Update<'appPreferences'>;
  recordRecipe: (id: string) => void;
  resetPreferences: () => Promise<boolean>;
};

const unavailable = async () => false;
const guest: Personalization = {
  enabled: false, profile: defaults.profiles, food: defaults.foodPreferences, goals: defaults.nutritionGoals,
  household: defaults.householdDefaults, shopping: defaults.shoppingPreferences, app: defaults.appPreferences,
  recent: defaults.recipeActivity.viewed, patchProfile: unavailable, patchFood: unavailable, patchGoals: unavailable,
  patchHousehold: unavailable, patchShopping: unavailable, patchApp: unavailable, recordRecipe: () => {}, resetPreferences: unavailable,
};
const Context = createContext(guest);

function AccountPreferences({ children }: { children: ReactNode }) {
  const [profile, saveProfile] = usePersonalDocument('profiles');
  const [food, saveFood] = usePersonalDocument('foodPreferences');
  const [goals, saveGoals] = usePersonalDocument('nutritionGoals');
  const [household, saveHousehold] = usePersonalDocument('householdDefaults');
  const [shopping, saveShopping] = usePersonalDocument('shoppingPreferences');
  const [app, saveApp] = usePersonalDocument('appPreferences');
  const [activity, saveActivity] = usePersonalDocument('recipeActivity');

  const patchProfile = usePatch<'profiles'>(saveProfile);
  const patchFood = usePatch<'foodPreferences'>(saveFood);
  const patchGoals = usePatch<'nutritionGoals'>(saveGoals);
  const patchHousehold = usePatch<'householdDefaults'>(saveHousehold);
  const patchShopping = usePatch<'shoppingPreferences'>(saveShopping);
  const patchApp = usePatch<'appPreferences'>(saveApp);
  const recordRecipe = useCallback((id: string) => {
    void saveActivity((current) => current.viewed[0] === id ? current : ({
      viewed: [id, ...current.viewed.filter((value) => value !== id)].slice(0, RECENT_RECIPE_LIMIT),
    }));
  }, [saveActivity]);

  const resetPreferences = useCallback(async () => {
    const saved = await Promise.all([
      patchFood(defaults.foodPreferences), patchGoals(defaults.nutritionGoals), patchHousehold(defaults.householdDefaults),
      patchShopping(defaults.shoppingPreferences), patchApp(defaults.appPreferences),
    ]);
    return saved.every(Boolean);
  }, [patchFood, patchGoals, patchHousehold, patchShopping, patchApp]);

  const value = useMemo<Personalization>(() => ({
    enabled: true, profile, food, goals, household, shopping, app, recent: activity.viewed,
    patchProfile, patchFood, patchGoals, patchHousehold, patchShopping, patchApp, recordRecipe, resetPreferences,
  }), [profile, food, goals, household, shopping, app, activity, patchProfile, patchFood, patchGoals, patchHousehold,
    patchShopping, patchApp, recordRecipe, resetPreferences]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function PersonalizationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? <AccountPreferences key={user.uid}>{children}</AccountPreferences> : <>{children}</>;
}

export const usePersonalization = () => useContext(Context);

export function useAccountName() {
  const { displayName } = useAuth();
  return usePersonalization().profile.displayName || displayName;
}
