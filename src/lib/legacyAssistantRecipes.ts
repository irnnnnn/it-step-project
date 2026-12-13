import { restoreDrafts } from '@/src/lib/assistant/storage';
import type { GeneratedRecipe } from '@/src/lib/assistant/contract';
import { stableDigest } from '@/src/lib/firebase/operations';
import type { PersonalRecipe } from '@/src/lib/personalRecipes';

export async function generatedRecipeId(recipe: GeneratedRecipe) {
  return 'ai-' + await stableDigest(JSON.stringify(recipe));
}

export async function migrateAssistantRecipes(saved: Record<string, unknown>): Promise<Record<string, PersonalRecipe>> {
  return Object.fromEntries(await Promise.all(restoreDrafts(saved).recipes.map(async ({ recipe }) =>
    [await generatedRecipeId(recipe), { kind: 'ai', recipe, archived: false } satisfies PersonalRecipe])));
}
