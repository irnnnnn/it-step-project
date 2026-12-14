import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { activeAppliances } from '@/src/data/planner';
import { useAuth } from './AuthContext';
import { useStoredUserState } from './useStoredUserState';
import { ACCOUNT_DEFAULTS as defaults } from '@/src/lib/accountDefaults';
import { HIDDEN_RECOMMENDATION_LIMIT, PERSONAL_KEYS, RECENT_RECIPE_LIMIT } from '@/src/lib/accountOptions';
import { isUserPayload, type UserPayload } from '@/src/lib/firebase/userSchema';
import { useUserDataScope } from './UserDataScope';
import { isEntityId } from '@/src/lib/domainValidation';
import { userStorage } from '@/src/lib/localStorage';

type PersonalDocument = keyof typeof PERSONAL_KEYS;
type Update<C extends PersonalDocument> = (patch: Partial<UserPayload<C>>) => Promise<boolean>;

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
  recommendations: UserPayload<'recommendationPreferences'>;
  recent: readonly string[];
  patchProfile: Update<'profiles'>;
  patchFood: Update<'foodPreferences'>;
  patchGoals: Update<'nutritionGoals'>;
  patchHousehold: Update<'householdDefaults'>;
  patchShopping: Update<'shoppingPreferences'>;
  patchApp: Update<'appPreferences'>;
  patchRecommendations: Update<'recommendationPreferences'>;
  hideRecommendation: (id: string) => Promise<boolean>;
  resetRecommendationLearning: () => Promise<boolean>;
  recordRecipe: (id: string) => void;
  resetPreferences: () => Promise<boolean>;
};

const unavailable = async () => false;
const guest: Personalization = {
  enabled: false, profile: defaults.profiles, food: defaults.foodPreferences, goals: defaults.nutritionGoals,
  household: defaults.householdDefaults, shopping: defaults.shoppingPreferences, app: defaults.appPreferences,
  recommendations: defaults.recommendationPreferences, patchRecommendations: unavailable, hideRecommendation: unavailable,
  resetRecommendationLearning: unavailable,
  recent: defaults.recipeActivity.viewed, patchProfile: unavailable, patchFood: unavailable, patchGoals: unavailable,
  patchHousehold: unavailable, patchShopping: unavailable, patchApp: unavailable, recordRecipe: () => {}, resetPreferences: unavailable,
};
const Context = createContext(guest);

function useRecommendationPreferences() {
  const [recommendations, save] = usePersonalDocument('recommendationPreferences');
  const patchRecommendations = usePatch<'recommendationPreferences'>(save);
  const hideRecommendation = useCallback(async (id: string) => {
    if (!isEntityId(id)) return false;
    const saved = await save((current) => current.hidden.includes(id) || current.hidden.length >= HIDDEN_RECOMMENDATION_LIMIT ? current
      : { ...current, hidden: [...current.hidden, id] });
    return saved.hidden.includes(id);
  }, [save]);
  const resetRecommendationLearning = useCallback(() =>
    patchRecommendations({ hidden: [], learnAfter: new Date().toISOString() }), [patchRecommendations]);
  return useMemo(() => ({ recommendations, patchRecommendations, hideRecommendation, resetRecommendationLearning }),
    [recommendations, patchRecommendations, hideRecommendation, resetRecommendationLearning]);
}

function GuestPreferences({ children }: { children: ReactNode }) {
  const preferences = useRecommendationPreferences();
  const value = useMemo(() => ({ ...guest, ...preferences }), [preferences]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

function readRecentViews(key: string): string[] {
  const local = userStorage.read(key);
  if (!local.ok || local.value === null) return [];
  try {
    const parsed: unknown = JSON.parse(local.value);
    return Array.isArray(parsed) ? parsed.filter(isEntityId).slice(0, RECENT_RECIPE_LIMIT) : [];
  } catch { return []; }
}

function AccountPreferences({ children }: { children: ReactNode }) {
  const [profile, saveProfile] = usePersonalDocument('profiles');
  const [storedFood, saveFood] = usePersonalDocument('foodPreferences');
  const food = useMemo(() => storedFood.appliances?.includes('grill')
    ? { ...storedFood, appliances: activeAppliances(storedFood.appliances) } : storedFood, [storedFood]);
  const [goals, saveGoals] = usePersonalDocument('nutritionGoals');
  const [household, saveHousehold] = usePersonalDocument('householdDefaults');
  const [shopping, saveShopping] = usePersonalDocument('shoppingPreferences');
  const [app, saveApp] = usePersonalDocument('appPreferences');
  const [activity] = usePersonalDocument('recipeActivity');
  const preferences = useRecommendationPreferences();
  const { keyFor } = useUserDataScope();
  const recentKey = keyFor('smakota-recent-views-local');
  const [localRecent, setLocalRecent] = useState(() => readRecentViews(recentKey));
  const recent = useMemo(() => [...new Set([...localRecent, ...activity.viewed])].slice(0, RECENT_RECIPE_LIMIT),
    [localRecent, activity]);

  const patchProfile = usePatch<'profiles'>(saveProfile);
  const patchFood = usePatch<'foodPreferences'>(saveFood);
  const patchGoals = usePatch<'nutritionGoals'>(saveGoals);
  const patchHousehold = usePatch<'householdDefaults'>(saveHousehold);
  const patchShopping = usePatch<'shoppingPreferences'>(saveShopping);
  const patchApp = usePatch<'appPreferences'>(saveApp);
  const recordRecipe = useCallback((id: string) => {
    if (!isEntityId(id)) return;
    const current = readRecentViews(recentKey);
    if (current[0] === id) return;
    const next = [id, ...current.filter((value) => value !== id)].slice(0, RECENT_RECIPE_LIMIT);
    if (userStorage.write(recentKey, JSON.stringify(next))) setLocalRecent(next);
  }, [recentKey]);

  const resetPreferences = useCallback(async () => {
    const saved = await Promise.all([
      patchFood(defaults.foodPreferences), patchGoals(defaults.nutritionGoals), patchHousehold(defaults.householdDefaults),
      patchShopping(defaults.shoppingPreferences), patchApp(defaults.appPreferences),
      preferences.patchRecommendations({ ...defaults.recommendationPreferences, learnAfter: new Date().toISOString() }),
    ]);
    return saved.every(Boolean);
  }, [patchFood, patchGoals, patchHousehold, patchShopping, patchApp, preferences.patchRecommendations]);

  const value = useMemo<Personalization>(() => ({
    enabled: true, profile, food, goals, household, shopping, app, recent, ...preferences,
    patchProfile, patchFood, patchGoals, patchHousehold, patchShopping, patchApp, recordRecipe, resetPreferences,
  }), [profile, food, goals, household, shopping, app, recent, preferences, patchProfile, patchFood, patchGoals, patchHousehold,
    patchShopping, patchApp, recordRecipe, resetPreferences]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function PersonalizationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? <AccountPreferences key={user.uid}>{children}</AccountPreferences> : <GuestPreferences>{children}</GuestPreferences>;
}

export const usePersonalization = () => useContext(Context);

export function useAccountName() {
  const { displayName } = useAuth();
  return usePersonalization().profile.displayName || displayName;
}
