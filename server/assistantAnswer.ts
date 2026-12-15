import { getIngredient } from '@/src/data/ingredients';
import { loadRecipeDetails } from '@/src/data/loadRecipeDetails';
import { COMMON_DISLIKES, DIET_STYLES, KITCHEN_APPLIANCES, MAJOR_ALLERGENS } from '@/src/data/planner';
import { pantryDate } from '@/src/lib/pantryDetails';
import { prepareRecipeSearch } from '@/src/lib/recipeSearch';
import { MAX_MODEL_BYTES, MAX_RECIPE_CARDS, readModelReply, readPlan, type AssistantRequest, type Reply } from '@/src/lib/assistant/contract';
import { acceptsGenerated, assistantCatalog, commonIngredients, compatible, emptyRestrictions, explicitRestrictions, findNamedRecipe,
  inferIntent, mergeRestrictions, rankAssistantCandidates, standaloneSubstitutions, verifiedSubstitutions } from '@/src/lib/assistant/food';
import { asksAboutPantry, asksForNewRecipe, asksForOnlyIngredients, proteinGroups, readPlanFromMessage, requestedDishCount, requestedIngredientGroups,
  requestedServings } from '@/src/lib/assistant/query';
import { parseFoodRequest } from '@/src/lib/food/request';
import type { AssistantGenerate, ModelTrace } from './assistantModel';
import { classifyAssistantFailure, upstreamFacts, type AssistantCode, type AssistantStage, type StageExtra } from './assistantStages';

// These verified rules apply only to cold or serving uses. Without a recipe, a hot cooking request excludes them.
const coldOnlyRules = new Set(['plain-greek-yogurt', 'greek-yogurt-for-mayonnaise', 'olive-oil-for-dressing']);

export type Generate = AssistantGenerate;
type StageFn = (stage: AssistantStage, status: 'ok' | 'error', code: AssistantCode, extra?: StageExtra) => void;
/** Optional per-stage logging. `facts` is filled with the model request facts so a failure line can name them too. */
export type AnswerTrace = { stage?: StageFn; facts?: StageExtra };
export type AnswerEvent = {
  outcome: 'provider_ok' | 'optional_field_rejected' | 'draft_rejected' | 'catalog_fallback' | 'partial_match_fallback' | 'no_catalog_match' |
    'pantry_clarification' | 'local_plan_fallback' | 'reply';
  code?: AssistantCode;
  field?: string; count?: number; catalog?: number; drafts?: number;
};

const enumIds = {
  allergens: MAJOR_ALLERGENS.map(({ id, label }) => [id, label]),
  dislikes: COMMON_DISLIKES.map(({ id, label }) => [id, label]),
  diets: DIET_STYLES.map(({ id, label }) => [id, label]),
  appliances: KITCHEN_APPLIANCES.map(({ id, name }) => [id, name]),
  meals: ['breakfast', 'lunch', 'dinner', 'snack'],
};
const staples = ['water', 'salt', 'black_pepper', 'oil'];

export async function answerAssistant(input: AssistantRequest, generate: Generate, signal: AbortSignal,
  emit?: (event: AnswerEvent) => void, trace: AnswerTrace = {}): Promise<Reply> {
  const stage: StageFn = trace.stage ?? (() => {});
  const facts = trace.facts ?? {};
  const { language, message, history, context } = input;
  const intent = input.intent === 'ideas' ? inferIntent(message) : input.intent;
  const copy = (uk: string, en: string) => language === 'uk' ? uk : en;
  // Restrictions stated in this conversation are temporary: they are merged with the saved profile
  // (profile allergens always stay) and returned for display only, never saved.
  const requested = explicitRestrictions([...history.filter(({ role }) => role === 'user').map(({ text }) => text), message].join('\n'));
  const restrictions = mergeRestrictions(context?.restrictions ?? emptyRestrictions, requested);
  const newRecipe = asksForNewRecipe(message) && (intent === 'ideas' || intent === 'recipe');
  const parsed = parseFoodRequest(message);
  const namedGroups = requestedIngredientGroups(message, parsed);
  const groups = namedGroups.map(({ ids }) => ids);
  const missingAtHome = new Set(parsed.missingIds);
  const proteins = proteinGroups(groups);
  const specified = [...new Set(groups.flat())];
  const explicitPlan = readPlanFromMessage(message);
  const servings = requestedServings(message);
  const showsRecipes = intent === 'ideas' || intent === 'recipe';
  const requestedRecipeCount = showsRecipes ? requestedDishCount(message) : undefined;
  const desired = Math.min(requestedRecipeCount ?? (newRecipe ? 1 : 3), MAX_RECIPE_CARDS);
  const selected = input.recipeId ? assistantCatalog.get(input.recipeId) : findNamedRecipe(message);

  const inStock = (context?.pantry ?? []).filter(({ expiresOn }) => !expiresOn || expiresOn >= pantryDate());
  stage('context', 'ok', 'ok', { historyTurns: history.length, pantryItems: inStock.length, personalized: Boolean(context) });
  if (intent === 'ideas' && asksAboutPantry(message) && !inStock.length && !specified.length) {
    emit?.({ outcome: 'pantry_clarification' });
    return { recipeIds: [], restrictions: requested, answer: context
      ? copy('Додай продукти в холодильник або напиши, що маєш удома.', 'Add pantry ingredients or tell me what you have.')
      : copy('Увімкни «Врахувати мої дані» або напиши, які продукти маєш удома.', 'Turn on “Use my context” or tell me what ingredients you have.') };
  }
  const stockIds = inStock.filter(({ quantity }) => quantity !== null).map(({ ingredient }) => ingredient);
  const source = !newRecipe && selected ? compatible(selected, restrictions) ?? undefined : undefined;
  const preference = (recipe: NonNullable<typeof selected>) =>
    compatible(recipe, restrictions) ? input.candidates.includes(recipe.id) ? 8 : 0 : null;
  const candidates = intent === 'ideas' || intent === 'recipe' ? rankAssistantCandidates(message, preference, 8, stockIds, { parsed })
    .flatMap((id) => compatible(assistantCatalog.get(id)!, restrictions) ?? []) : [];
  const knownIds = new Set(candidates.map(({ id }) => id).concat(source ? source.id : []));
  const matchesAll = (recipe: NonNullable<typeof source>) => groups.every((group) => recipe.pantryIds.some((id) => group.includes(id)));
  // When no catalog recipe contains every named product, say so and offer recipes with part of them
  // instead of silently dropping a requirement.
  const fullMatch = groups.length < 2 || candidates.some(matchesAll);
  const alternatives = !fullMatch && !newRecipe && intent === 'ideas' ? rankAssistantCandidates(message, preference, 6, stockIds, { parsed, relaxed: true })
    .filter((id) => !knownIds.has(id)).flatMap((id) => compatible(assistantCatalog.get(id)!, restrictions) ?? []) : [];
  const name = (id: string) => {
    const ingredient = getIngredient(id);
    return ingredient ? copy(ingredient.label, ingredient.labelEn) : id;
  };
  const toApi = (recipe: NonNullable<typeof source>) => ({
    id: recipe.id, title: copy(recipe.title, recipe.english.title),
    minutes: recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0), servings: recipe.baseServings, difficulty: recipe.difficulty,
    ingredients: recipe.ingredients.flatMap(({ ingredientId, pantryId }) => {
      const id = ingredientId ?? pantryId;
      return id ? [[id, name(id)]] : [];
    }).slice(0, 14),
    appliances: recipe.appliances, allergens: recipe.allergens,
  });
  const substitutions = intent === 'substitute' ? source
    ? verifiedSubstitutions(source, restrictions).filter(({ rule }) => !specified.length || specified.includes(rule.from)).map(({ rule }) => rule)
    : standaloneSubstitutions(specified, restrictions) : [];
  const details = source && intent === 'recipe' ? await loadRecipeDetails(source).catch(() => null) : null;
  const sourceSteps = details ? (language === 'uk' ? details.steps : details.english.steps)
    .map(({ instruction }) => instruction.slice(0, 300)).slice(0, 8) : [];
  const draftAllowed = (intent === 'ideas' || newRecipe) && !source && restrictions.selectedDiet === 'no_limits' &&
    (!restrictions.accountDiet || restrictions.accountDiet === 'no_limits') && !restrictions.selectedDislikes.length;
  const pantryOnly = asksForOnlyIngredients(message);
  const available = pantryOnly ? [...specified, ...stockIds, ...staples] : [...specified, ...stockIds, ...commonIngredients];
  const draftIngredients = draftAllowed ? [...new Set(available)].filter((id) => {
    const ingredient = getIngredient(id);
    return ingredient && ingredient.kind !== 'supply' && !restrictions.avoidedIngredients?.includes(id) && !missingAtHome.has(id) &&
      !ingredient.allergens?.some((allergen) => restrictions.selectedAllergens.includes(allergen));
  }).slice(0, 36) : [];
  const settings = context ? {
    restrictions,
    // Planning only reads parameters from the request; Smakota uses the pantry itself when it builds the menu.
    ...(intent === 'plan' ? {} : { pantry: inStock.map(({ ingredient, ...rest }) => ({ id: ingredient, label: name(ingredient), ...rest })) }),
    ...(intent === 'plan' ? { adults: context.adults, children: context.children, servings: context.servings,
      budget: context.budget, goals: context.goals, menu: context.menu.filter((id) => assistantCatalog.has(id)) } : {}),
    ...(intent === 'ideas' ? { liked: context.liked, favorites: context.favorites.filter((id) => knownIds.has(id)),
      servings: context.servings, goals: context.goals } : {}),
  } : { restrictions };

  stage('catalog', 'ok', 'ok', { candidates: candidates.length + alternatives.length, recipes: knownIds.size,
    substitutions: substitutions.length, draftIngredients: draftIngredients.length });
  const plan = intent === 'plan';
  const prompt = {
    language, intent, request: message, history: history.map((turn) => ({ ...turn, text: turn.text.slice(0, 850) })),
    settings, enums: plan ? { ...enumIds, appliances: undefined } : enumIds, servings, desired, newRecipe, pantryOnly, planParameters: explicitPlan,
    requestedIngredients: groups.map((group) => group.slice(0, 6).map((id) => [id, name(id)])),
    requestDetails: {
      excluded: parsed.concepts.exclude.map(({ label }) => label[language]),
      missingAtHome: parsed.concepts.missing.map(({ label }) => label[language]),
      optional: parsed.concepts.optional.map(({ label }) => label[language]),
      allowed: parsed.concepts.allowed.map(({ label }) => label[language]),
      statedAllergies: parsed.allergies, statedIntolerances: parsed.intolerances,
      catalogHasAllRequested: fullMatch,
    },
    candidates: candidates.map(toApi), recipe: source ? toApi(source) : undefined,
    steps: sourceSteps.length ? sourceSteps : undefined,
    substitutions: substitutions.map((rule) => ({
      from: name(rule.from), to: rule.name[language], ratio: rule.ratio, instructions: rule.instructions[language],
      worksFor: rule.context[language], notFor: rule.notFor[language], ...(rule.safety ? { safety: rule.safety[language] } : {}),
    })),
    draftIngredients: draftIngredients.map((id) => ({ id, name: name(id) })),
  };
  while (prompt.history.length && Buffer.byteLength(JSON.stringify(prompt)) > MAX_MODEL_BYTES) prompt.history.shift();
  const modelTrace: ModelTrace = {
    onRequest: (request) => Object.assign(facts, request),
    onResponse: (response) => {
      Object.assign(facts, response);
      stage('model', 'ok', 'ok', facts);
    },
    onFallback: (error) => {
      const rejected = classifyAssistantFailure(error, { timedOut: false, disconnected: false });
      stage('model', 'error', rejected.code, { ...facts, ...upstreamFacts(rejected), fallback: true });
    },
  };
  let raw: unknown;
  try {
    raw = await generate(prompt, signal, modelTrace);
  } catch (error) {
    // Planning needs only its parameters, which Smakota reads from the request itself. When Gemini fails, the user still
    // gets the plan preview with the parameters found locally and a clear note; the failure is logged with its own code.
    const local = plan && (explicitPlan.days || explicitPlan.budget !== undefined || explicitPlan.servings || explicitPlan.meals.length);
    if (!local || (signal.aborted && signal.reason instanceof DOMException && signal.reason.name === 'AbortError')) throw error;
    const failure = classifyAssistantFailure(error, { timedOut: signal.aborted, disconnected: false });
    stage(failure.stage, 'error', failure.code, { ...facts, ...upstreamFacts(failure) });
    stage('validation', 'ok', 'local_plan_fallback');
    emit?.({ outcome: 'local_plan_fallback', code: failure.code });
    return { recipeIds: [], restrictions: requested, plan: readPlan(Object.fromEntries(Object.entries(explicitPlan)
      .filter(([, value]) => value !== undefined && (!Array.isArray(value) || value.length)))),
    answer: copy('ШІ-помічник зараз не відповів, тому параметри меню розпізнано з твого запиту без нього. Перевір їх і розрахуй меню за даними «Смакоти».',
      'The AI assistant did not respond, so the menu parameters were read from your request without it. Review them and calculate a menu with Smakota’s data.') };
  }
  stage('response', 'ok', 'ok', { responseBytes: facts.responseBytes });
  emit?.({ outcome: 'provider_ok' });
  const rejectedFields: string[] = [];
  const response = readModelReply(raw, (field) => {
    rejectedFields.push(field);
    emit?.({ outcome: 'optional_field_rejected', field });
  });
  stage('validation', 'ok', rejectedFields.length ? 'optional_field_rejected' : 'ok',
    rejectedFields.length ? { fields: [...new Set(rejectedFields)] } : {});
  const modelRestrictions = mergeRestrictions(requested, response.restrictions);
  const finalRestrictions = mergeRestrictions(restrictions, response.restrictions);
  const validCatalogIds = (ids: string[]) => [...new Set(ids)].filter((id) => {
    const recipe = assistantCatalog.get(id);
    return knownIds.has(id) && recipe && compatible(recipe, finalRestrictions) && (!requestedRecipeCount || matchesAll(recipe));
  });
  let recipeIds = showsRecipes ? validCatalogIds([...(source ? [source.id] : []), ...response.recipeIds]).slice(0, desired) : [];
  const rawDrafts = response.generatedRecipes?.length ? response.generatedRecipes : response.generated ? [response.generated] : [];
  const seenDrafts = new Set<string>();
  const validatedDrafts = rawDrafts.filter((draft) => {
    const title = prepareRecipeSearch(draft.title).phrase;
    const used = new Set(draft.ingredients.map(({ id }) => id));
    if (!draftAllowed || !acceptsGenerated(draft, finalRestrictions) || !draft.ingredients.every(({ id }) => draftIngredients.includes(id)) ||
        groups.filter((group) => group.some((id) => used.has(id))).length < (requestedRecipeCount ? groups.length : Math.ceil(groups.length / 2)) ||
        proteins.some((group) => !group.some((id) => used.has(id))) ||
        (explicitPlan.maxMinutes && draft.minutes > explicitPlan.maxMinutes) ||
        !title || seenDrafts.has(title) || [...assistantCatalog.values()].some((recipe) => [recipe.title, recipe.english.title]
          .some((catalogTitle) => prepareRecipeSearch(catalogTitle).phrase === title))) return false;
    seenDrafts.add(title);
    return true;
  });
  const drafts = validatedDrafts.slice(0, Math.max(0, desired - recipeIds.length));
  if (validatedDrafts.length < rawDrafts.length) emit?.({ outcome: 'draft_rejected', count: rawDrafts.length - validatedDrafts.length });

  let answer = response.answer;
  let sections = response.sections;
  let catalogFallback = false;
  const remaining = desired - recipeIds.length - drafts.length;
  if (intent === 'ideas' && !newRecipe && remaining > 0 &&
      (requestedRecipeCount ? groups.length > 0 : !recipeIds.length && !drafts.length)) {
    const additional = validCatalogIds(candidates.map(({ id }) => id)).filter((id) => !recipeIds.includes(id)).slice(0, remaining);
    if (additional.length) {
      recipeIds = [...recipeIds, ...additional];
      catalogFallback = true;
      emit?.({ outcome: 'catalog_fallback', catalog: additional.length });
    }
  }
  if (requestedRecipeCount) {
    answer = copy('Ось результат перевірки рецептів за твоїм запитом.', 'Here are the results for your recipe request.');
    sections = undefined;
  }
  let partialNote: string | undefined;
  if (showsRecipes && !newRecipe && !recipeIds.length && !drafts.length && alternatives.length) {
    const fallback = alternatives.filter((recipe) => compatible(recipe, finalRestrictions)).map(({ id }) => id).slice(0, desired);
    if (fallback.length) {
      recipeIds = fallback;
      catalogFallback = true;
      const list = namedGroups.map(({ label }) => label[language]).join(language === 'uk' ? ' та ' : ' and ');
      partialNote = copy(`У каталозі немає перевіреної страви, де є одночасно ${list}. Нижче — страви з частиною цих продуктів; можеш уточнити запит.`,
        `The catalog has no verified dish with ${list} together. Below are dishes with some of them; you can refine the request.`);
      emit?.({ outcome: 'partial_match_fallback', catalog: fallback.length });
    }
  }
  if (showsRecipes && !newRecipe && !recipeIds.length) emit?.({ outcome: 'no_catalog_match' });

  const strict = finalRestrictions.selectedAllergens.length || finalRestrictions.selectedDislikes.length ||
    finalRestrictions.avoidedIngredients?.length || finalRestrictions.selectedDiet !== 'no_limits' ||
    (finalRestrictions.accountDiet && finalRestrictions.accountDiet !== 'no_limits');
  if (strict && showsRecipes) {
    answer = recipeIds.length || drafts.length
      ? copy('Нижче страви, які пройшли перевірку за обмеженнями. За алергії перевір етикетки й можливий перехресний контакт.',
        'These dishes passed the restriction checks. For allergies, verify labels and possible cross-contact.')
      : copy('Зараз немає варіанта, який вдалося перевірити за всіма обмеженнями. Можеш уточнити інгредієнти або спосіб приготування.',
        'I could not verify an option against all the restrictions. You can specify the ingredients or cooking method.');
    sections = undefined;
  }

  if (partialNote) {
    answer = strict ? `${partialNote} ${answer}` : partialNote;
    sections = undefined;
  } else if (showsRecipes && groups.length > 1 && recipeIds.length && !requestedRecipeCount) {
    // Name the requested products that some shown dishes do not contain.
    const lacking = namedGroups.filter(({ ids }) => recipeIds.some((id) => !assistantCatalog.get(id)?.pantryIds.some((item) => ids.includes(item))));
    if (lacking.length) answer = `${answer} ${copy('Не в кожній страві є:', 'Not every dish includes:')} ${lacking.map(({ label }) => label[language]).join(', ')}.`;
  }

  const recipeSwaps = source && intent === 'substitute' ? verifiedSubstitutions(source, finalRestrictions)
    .filter(({ rule }) => !specified.length || specified.includes(rule.from)) : [];
  const ingredientSwaps = !selected && intent === 'substitute' ? standaloneSubstitutions(specified, finalRestrictions)
    .filter((rule) => !coldOnlyRules.has(rule.id) || !/(?:соус|тушку|кип'ят|кипят|горяч|гаряч|запі|запе|hot|bake|simmer|boil)/iu.test(message)) : [];
  if (intent === 'substitute') {
    answer = recipeSwaps.length || ingredientSwaps.length
      ? copy('Ось перевірений варіант заміни й умови, за яких він підходить.', 'Here is a verified substitution and when it works.')
      : copy('Для цього інгредієнта або способу приготування підтвердженої заміни не знайдено. Уточни страву й на якому етапі додаєш продукт.',
        'I could not verify a replacement for this ingredient or cooking method. Tell me the dish and when the ingredient is added.');
    sections = undefined;
  }
  if (intent === 'shopping' || intent === 'plan') {
    answer = intent === 'plan' ? copy('Перевір параметри та розрахуй меню за даними «Смакоти».',
      'Review the parameters and calculate a menu with Smakota’s data.')
      : copy('Нижче порівняння за даними «Смакоти» для поточного списку покупок.',
        'Below is Smakota’s comparison for your current shopping list.');
    sections = undefined;
  }
  if (!strict && intent === 'recipe' && recipeIds[0] === source?.id && sourceSteps.length && !sections?.length) {
    sections = [{ title: copy('Кроки з каталогу', 'Steps from the catalog'), items: sourceSteps }];
  }
  const planReply = plan && (response.plan || explicitPlan.days || explicitPlan.meals.length ||
    explicitPlan.servings || explicitPlan.budget !== undefined) ? readPlan({
      ...response.plan,
      ...Object.fromEntries(Object.entries(explicitPlan).filter(([, value]) => value !== undefined && (!Array.isArray(value) || value.length))),
    }) : undefined;
  emit?.({ outcome: 'reply', catalog: recipeIds.length, drafts: drafts.length });
  return { answer, sections, servings, requestedRecipeCount, recipeIds, catalogFallback: catalogFallback || undefined, restrictions: modelRestrictions, plan: planReply,
    generated: drafts[0], generatedRecipes: drafts.length ? drafts : undefined,
    substitution: recipeSwaps.length && source ? recipeSwaps.map(({ index, rule }) => ({ recipeId: source.id, index, ruleId: rule.id })) : undefined,
    ingredientSubstitutions: ingredientSwaps.length ? ingredientSwaps.map(({ id }) => id) : undefined };
}
