import { getIngredient } from '@/src/data/ingredients';
import { activeAppliances, COMMON_DISLIKES, MEAL_OPTIONS } from '@/src/data/planner';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import { generatedNutrition } from '@/src/lib/assistant/nutrients';
import type { PersonalRecipe } from '@/src/lib/personalRecipes';

export function personalRecipeSummary(id: string, saved: PersonalRecipe, sources?: ReadonlyMap<string, PlannerRecipe>): PlannerRecipe {
  const own = saved.kind === 'own' ? saved.recipe : null;
  const generated = saved.kind === 'ai' ? saved.recipe : null;
  const ingredients = own?.ingredients ?? generated!.ingredients.map(({ id, quantity, unit }) => ({
    ingredientId: id, name: getIngredient(id)!.label, amount: { value: quantity, unit },
  }));
  const defs = ingredients.map(({ ingredientId }) => getIngredient(ingredientId));
  const steps = own?.steps ?? generated!.steps.map((instruction, index) => ({
    stepNumber: String(index + 1), instruction, scaleMeasurements: true as const,
  }));
  const { title, description, servings, appliances } = saved.recipe;
  const ids = new Set(defs.flatMap((item) => item ? [item.id] : []));
  const source = own?.useSourceImage && own.sourceId ? sources?.get(own.sourceId) : undefined;
  const category = MEAL_OPTIONS.find(({ id }) => id === (own?.meal ?? 'dinner'))!.label as PlannerRecipe['category'];
  return {
    id, category, title, shortDescription: description, imageAlt: title,
    imageSrc: source?.imageSrc ?? '', aspectClassName: 'aspect-[4/3]', columnClassName: '',
    cookingTimeMinutes: generated?.minutes ?? ((own?.prepMinutes ?? 0) + (own?.cookMinutes ?? 0)),
    ...(own?.prepMinutes != null && own.cookMinutes != null && { preparationTimeMinutes: own.prepMinutes }),
    baseServings: servings, ingredients, steps, nutrition: generated ? generatedNutrition(generated) : null,
    english: { title, shortDescription: description, imageAlt: title, steps,
      ingredients: ingredients.map((item, index) => ({
        name: defs[index]?.labelEn ?? item.name, note: 'note' in item ? item.note : undefined,
      })) },
    origin: 'home', difficulty: own?.difficulty ?? 'medium', dishType: own?.dishType ?? 'main',
    meals: own ? [own.meal] : MEAL_OPTIONS.map(({ id }) => id), diets: [], vibes: [], appliances: activeAppliances(appliances),
    ...(appliances.includes('grill') && { requiresRetiredAppliance: true }),
    allergens: [...new Set(defs.flatMap((item) => item?.allergens ?? []))],
    dislikableIngredients: COMMON_DISLIKES.filter(({ id }) => ids.has(id) || (id === 'chili' && ids.has('chilli'))).map(({ id }) => id),
    pantryIds: [...ids],
    personalSource: saved.kind,
    ...(source?.credits?.photo && { credits: { photo: source.credits.photo } }),
  };
}
