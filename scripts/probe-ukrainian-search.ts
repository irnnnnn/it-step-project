// Prints how the current code understands a fixed set of Ukrainian/English queries.
// Used to compare behaviour before and after search changes: `node --import tsx scripts/probe-ukrainian-search.ts`.
import { requestedIngredients } from '@/src/lib/assistant/query';
import { explicitRestrictions, rankAssistantCandidates } from '@/src/lib/assistant/food';
import * as recipeSearch from '@/src/lib/recipeSearch';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { searchPantryItems } from '@/src/lib/pantryCatalog';
import * as nlu from '@/src/lib/assistant/food';

const assistantQueries = [
  'Приготуй з гречкою та буряком',
  'Приготуй щось із гречкою та буряком',
  'Що можна зробити з картоплею та куркою?',
  'Хочу вечерю без грибів',
  'Без молока, але з картоплею і куркою',
  'З рисом, але без морепродуктів',
  'Не хочу цибулю, проте часник можна',
  'Без яєць та молока',
  'Є курка, картопля та сметана, але немає цибулі',
  'Можна з грибами, але не з рибою',
  "Без м'яса, бажано з овочами",
  'Страви з курячим філе і твердим сиром',
  'Що зробити з кабачками та яйцями?',
  'Без часнику',
  'Без моркви',
  'Без масла',
];
const searchQueries = ['картоплю', 'картоплею', 'гречкою', 'буряком', 'куркою', 'кабачками', 'грибами', 'сиром', 'вершковим маслом',
  'курячим філе', 'яйцями', 'борщ', 'деруни', 'potato', 'chicken', 'mushrooms', 'buckwheat', 'картопля курка', 'картопла'];
const productQueries = ['картоплю', 'гречкою', 'буряком', 'куркою', 'яєць', 'грибів', 'сиром', 'масло', 'курячі стегна', 'молока', 'potato'];

const show = (value: unknown) => JSON.stringify(value);
// Works with the search API before (prepareRecipeSearch) and after (prepareRecipeQuery) the change.
const search = recipeSearch as unknown as Record<string, (...args: unknown[]) => unknown>;
const prepare = (text: string) => (search.prepareRecipeQuery ?? search.prepareRecipeSearch)(text);
const rank = (recipe: unknown, query: unknown) => search.rankRecipeSearch(search.getRecipeSearchIndex(recipe), query) as number | null;
console.log('## Assistant');
for (const message of assistantQueries) {
  const parse = (nlu as Record<string, unknown>).parseFoodRequest as ((text: string) => unknown) | undefined;
  const r = explicitRestrictions(message);
  console.log(`- ${message}\n  wanted=${show(requestedIngredients(message))}\n  allergens=${show(r.selectedAllergens)} dislikes=${show(r.selectedDislikes)} diet=${r.selectedDiet}\n  avoided=${show(r.avoidedIngredients)}`);
  if (parse) console.log(`  parsed=${show(parse(message))}`);
  const ids = rankAssistantCandidates(message, (recipe) => nlu.compatible(recipe, r) ? 0 : null, 5);
  console.log(`  candidates=${show(ids)}`);
}
console.log('\n## Recipe search');
const start = performance.now();
for (const text of searchQueries) {
  void 0;
  const query = prepare(text);
  const hits = PLANNER_RECIPES.flatMap((recipe) => {
    const tier = rank(recipe, query);
    return tier === null ? [] : [[tier, recipe.title] as const];
  }).sort((a, b) => a[0] - b[0]);
  console.log(`- ${text}: ${hits.length} → ${hits.slice(0, 4).map(([tier, title]) => `${tier}:${title}`).join('; ')}`);
}
console.log(`search time for ${searchQueries.length} queries over ${PLANNER_RECIPES.length} recipes: ${(performance.now() - start).toFixed(1)} ms (incl. first index build)`);
const t2 = performance.now();
for (let i = 0; i < 20; i++) for (const text of searchQueries) {
  const query = prepare(text);
  for (const recipe of PLANNER_RECIPES) rank(recipe, query);
}
console.log(`warm: ${((performance.now() - t2) / (20 * searchQueries.length)).toFixed(2)} ms per query`);
console.log('\n## Product search');
for (const text of productQueries) console.log(`- ${text}: ${searchPantryItems(text).slice(0, 6).map(({ id }) => id).join(', ')}`);
