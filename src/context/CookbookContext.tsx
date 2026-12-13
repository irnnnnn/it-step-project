import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { changeCookbook, restoreCookbook, type Cookbook, type CookbookAction } from '@/src/lib/cookbook';
import { useStoredUserState } from '@/src/context/useStoredUserState';
import { assistantRecipesSchema } from '@/src/lib/assistant/storage';
import { generatedRecipeId, migrateAssistantRecipes } from '@/src/lib/legacyAssistantRecipes';
import type { GeneratedRecipe } from '@/src/lib/assistant/contract';
import { personalRecipesSchema, PERSONAL_RECIPE_LIMIT, type PersonalRecipes } from '@/src/lib/personalRecipes';
import { personalRecipeSummary } from '@/src/lib/personalRecipeCatalog';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';

const schema = { key: 'smakota-cookbook', version: 1, versions: [1], restore: restoreCookbook };
interface CookbookContextValue {
  cookbook: Cookbook;
  editCookbook: (action: CookbookAction) => Promise<Cookbook>;
  personal: PersonalRecipes;
  updatePersonal: (apply: (current: PersonalRecipes) => PersonalRecipes) => Promise<PersonalRecipes>;
  personalCatalog: ReadonlyMap<string, PlannerRecipe>;
  saveAiRecipe: (recipe: GeneratedRecipe) => Promise<boolean>;
}
const CookbookContext = createContext<CookbookContextValue | null>(null);

export function CookbookProvider({ children }: { children: ReactNode }) {
  const [cookbook, update] = useStoredUserState(schema);
  const [personal, updatePersonal] = useStoredUserState(personalRecipesSchema);
  const [legacy] = useStoredUserState(assistantRecipesSchema);
  const [sources, setSources] = useState<ReadonlyMap<string, PlannerRecipe>>();
  const needsSources = Object.values(personal.recipes).some((entry) => entry.kind === 'own' && entry.recipe.useSourceImage);

  useEffect(() => {
    if (!needsSources || sources) return;
    let active = true;
    void import('@/src/data/plannerRecipes').then(({ PLANNER_RECIPES }) => {
      if (active) setSources(new Map(PLANNER_RECIPES.map((recipe) => [recipe.id, recipe])));
    }).catch(() => {});
    return () => { active = false; };
  }, [needsSources, sources]);

  useEffect(() => {
    if (!legacy.recipes.length) return;
    let active = true;
    void migrateAssistantRecipes(legacy).then((imported) => {
      if (!active) return;
      return updatePersonal((current) => Object.keys(imported).every((id) => Object.hasOwn(current.recipes, id)) ? current
        : { ...current, recipes: { ...imported, ...current.recipes } });
    }).catch(() => {});
    return () => { active = false; };
  }, [legacy, updatePersonal]);

  const editCookbook = useCallback((action: CookbookAction) => update((previous) => changeCookbook(previous, action)), [update]);
  const saveAiRecipe = useCallback(async (recipe: GeneratedRecipe) => {
    const id = await generatedRecipeId(recipe);
    const result = await updatePersonal((current) => {
      if (current.recipes[id]?.archived === false || (!current.recipes[id] &&
          Object.values(current.recipes).filter(({ archived }) => !archived).length >= PERSONAL_RECIPE_LIMIT)) return current;
      return { ...current, recipes: { ...current.recipes, [id]: { kind: 'ai', recipe, archived: false } } };
    });
    return result.recipes[id]?.archived === false;
  }, [updatePersonal]);

  const personalCatalog = useMemo(() => new Map(Object.entries(personal.recipes)
    .map(([id, entry]) => [id, personalRecipeSummary(id, entry, sources)])), [personal.recipes, sources]);
  const value = useMemo(() => ({ cookbook, editCookbook, personal, updatePersonal, personalCatalog, saveAiRecipe }),
    [cookbook, editCookbook, personal, updatePersonal, personalCatalog, saveAiRecipe]);
  return <CookbookContext.Provider value={value}>{children}</CookbookContext.Provider>;
}

export function useCookbook() {
  const context = useContext(CookbookContext);
  if (!context) throw new Error('useCookbook requires CookbookProvider.');
  return context;
}
