import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { getIngredient } from '@/src/data/ingredients';
import { loadRecipeDetails } from '@/src/data/loadRecipeDetails';
import { COMMON_DISLIKES, DIET_STYLES, KITCHEN_APPLIANCES, MAJOR_ALLERGENS } from '@/src/data/planner';
import { pantryDate } from '@/src/lib/pantryDetails';
import { MAX_REQUEST_BYTES, readModelReply, readRequest, type AssistantRequest, type Reply } from '@/src/lib/assistant/contract';
import { acceptsGenerated, assistantCatalog, commonIngredients, compatible, emptyRestrictions, explicitRestrictions, findNamedRecipe, mergeRestrictions,
  rankAssistantCandidates, verifiedSubstitutions } from '@/src/lib/assistant/food';
import { createFirebaseVerifier } from './assistantAuth';
import { readAssistantConfig } from './assistantConfig';
import { createGeminiModel } from './assistantModel';
import { generationTimeout, readQuotaLimits, type AssistantQuota, type QuotaDecision } from './assistantQuotaPolicy';

type Generate = (input: object, signal: AbortSignal) => Promise<unknown>;
type Verify = (token: string) => Promise<string | null>;
const quotaTimeout = 3000;

function quotaBackend(env: NodeJS.ProcessEnv): Promise<AssistantQuota | undefined> {
  return import('./assistantQuotaFirestore').then(({ createQuotaFirestore, openFirestoreQuota }) => {
    const client = createQuotaFirestore(env);
    return client && openFirestoreQuota(client.db, readQuotaLimits(env));
  }).catch(() => undefined);
}

async function acquireBeforeDeadline(quota: AssistantQuota, uid: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      quota.acquire(uid),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('quota-timeout')), quotaTimeout); }),
    ]);
  } finally { clearTimeout(timer); }
}

const enumIds = {
  allergens: MAJOR_ALLERGENS.map(({ id, label }) => [id, label]),
  dislikes: COMMON_DISLIKES.map(({ id, label }) => [id, label]),
  diets: DIET_STYLES.map(({ id, label }) => [id, label]),
  appliances: KITCHEN_APPLIANCES.map(({ id, name }) => [id, name]),
  meals: ['breakfast', 'lunch', 'dinner', 'snack'],
};

export async function answerAssistant(input: AssistantRequest, generate: Generate, signal: AbortSignal): Promise<Reply> {
  const { language, intent, message, history, context } = input;
  const requested = explicitRestrictions([...history.filter(({ role }) => role === 'user').map(({ text }) => text), message].join('\n'));
  const restrictions = mergeRestrictions(context?.restrictions ?? emptyRestrictions, requested);
  const selected = input.recipeId ? assistantCatalog.get(input.recipeId)
    : intent === 'substitute' || intent === 'recipe' ? findNamedRecipe(message) : undefined;
  const source = selected && compatible(selected, restrictions);
  const ids = input.candidates.length ? input.candidates : rankAssistantCandidates(message, (recipe) => compatible(recipe, restrictions) ? 0 : null);
  const candidates = intent === 'plan' || intent === 'shopping' ? [] : ids.flatMap((id) => {
    const recipe = assistantCatalog.get(id);
    return recipe && compatible(recipe, restrictions) ? [recipe] : [];
  });
  const knownIds = new Set(candidates.map(({ id }) => id).concat(source ? source.id : []));
  const inStock = (context?.pantry ?? []).filter(({ expiresOn }) => !expiresOn || expiresOn >= pantryDate());
  const names = (id: string) => {
    const item = getIngredient(id);
    return item ? (language === 'uk' ? item.label : item.labelEn) : id;
  };
  const listId = (recipe: typeof candidates[number]) => ({ id: recipe.id,
    title: language === 'uk' ? recipe.title : recipe.english.title, minutes: recipe.cookingTimeMinutes,
    ingredients: recipe.ingredients.map(({ ingredientId, pantryId }) => ingredientId ?? pantryId).filter(Boolean),
    appliances: recipe.appliances, diets: recipe.diets, allergens: recipe.allergens });
  const toApi = (recipe: typeof candidates[number]) => {
    const data = listId(recipe);
    return { ...data, ingredients: data.ingredients.map((id) => [id, names(id!)]) };
  };
  const subs = source && intent === 'substitute' ? verifiedSubstitutions(source, restrictions) : [];
  const details = source && intent === 'recipe' ? await loadRecipeDetails(source).catch(() => null) : null;
  const draftAllowed = intent === 'ideas' && !source && restrictions.selectedDiet === 'no_limits' &&
    (!restrictions.accountDiet || restrictions.accountDiet === 'no_limits') && !restrictions.selectedDislikes.length;
  const stockDraftIngredients = inStock.map(({ ingredient }) => ingredient).filter((id) => commonIngredients.includes(id));
  const draftIngredients = draftAllowed ? [...new Set([...stockDraftIngredients, ...commonIngredients])]
    .filter((id) => !restrictions.avoidedIngredients?.includes(id) &&
      !getIngredient(id)?.allergens?.some((allergen) => restrictions.selectedAllergens.includes(allergen)) &&
      getIngredient(id)?.kind !== 'supply').slice(0, 28) : [];
  const settings = context ? {
    restrictions,
    pantry: inStock.map(({ ingredient, ...rest }) => ({ id: ingredient, label: names(ingredient), ...rest })),
    ...(intent === 'plan' ? { adults: context.adults, children: context.children, servings: context.servings,
      budget: context.budget, goals: context.goals, menu: context.menu.filter((id) => assistantCatalog.has(id)) } : {}),
    ...(intent === 'ideas' ? { liked: context.liked, favorites: context.favorites.filter((id) => knownIds.has(id)),
      servings: context.servings, goals: context.goals } : {}),
  } : { restrictions };
  const response = readModelReply(await generate({
    language, intent, request: message, history, settings, enums: enumIds,
    candidates: candidates.map(toApi), recipe: source ? toApi(source) : undefined,
    steps: details ? (language === 'uk' ? details.steps : details.english.steps).map(({ instruction }) => instruction.slice(0, 300)).slice(0, 12) : undefined,
    substitutions: subs.map(({ rule }) => ({ from: names(rule.from), to: names(rule.to), ratio: rule.ratio })),
    draftIngredients: draftIngredients.length ? draftIngredients.map((id) => ({ id, name: names(id) })) : undefined,
  }, signal));
  const modelRestrictions = mergeRestrictions(requested, response.restrictions);
  const finalRestrictions = mergeRestrictions(restrictions, response.restrictions);
  const recipeIds = response.recipeIds.filter((id) => {
    const entry = assistantCatalog.get(id);
    return knownIds.has(id) && entry && compatible(entry, restrictions, response.restrictions, finalRestrictions);
  });
  const generated = !recipeIds.length && draftIngredients.length && response.generated &&
    acceptsGenerated(response.generated, finalRestrictions) && response.generated.ingredients.every(({ id }) => draftIngredients.includes(id)) &&
    ![...assistantCatalog.values()].some((recipe) => [recipe.title, recipe.english.title].some((title) =>
      title.toLocaleLowerCase(language) === response.generated!.title.toLocaleLowerCase(language)))
    ? response.generated : undefined;
  // Use structured projections for restrictions, substitutions, plans, and prices. Model copy must not contradict them.
  let answer = response.answer;
  if (intent === 'ideas' && recipeIds.length) answer = language === 'uk' ? 'Ці страви є в каталозі «Смакоти».'
    : 'These dishes are in the Smakota catalog.';
  if (intent === 'ideas' && !recipeIds.length && !generated) answer = language === 'uk' ? 'Можу пошукати за назвою страви або інгредієнтом.'
    : 'I can search by dish name or ingredient.';
  if (intent === 'substitute') answer = language === 'uk' ? 'Перевірені заміни та їхні пропорції наведено нижче.'
    : 'See the verified substitutions and their ratios below.';
  if (intent === 'plan' || intent === 'shopping') answer = language === 'uk' ? 'Ось попередній розрахунок «Смакоти».'
    : 'Here is a preview calculated by Smakota.';
  if ((intent === 'ideas' || intent === 'recipe') && (finalRestrictions.selectedAllergens.length || finalRestrictions.avoidedIngredients?.length ||
      finalRestrictions.selectedDislikes.length || finalRestrictions.selectedDiet !== 'no_limits' || finalRestrictions.accountDiet)) {
    answer = language === 'uk' ? 'Добірка враховує зазначені обмеження. За алергії перевіряйте етикетки й можливий перехресний контакт.'
      : 'The selection respects the stated restrictions. For allergies, check product labels and possible cross-contact.';
  }
  return { answer, recipeIds, restrictions: modelRestrictions,
    plan: intent === 'plan' ? response.plan : undefined, generated,
    substitution: source && intent === 'substitute' ? verifiedSubstitutions(source, finalRestrictions)
      .map(({ index, rule }) => ({ recipeId: source.id, index, ruleId: rule.id })) : undefined };
}

type Dependencies = { verify?: Verify; generate?: Generate; quota?: AssistantQuota };

export function createAssistantRouter(env = process.env, overrides: Dependencies = {}) {
  const router = express.Router();
  const { key, model, validModel, firestore, authProject, quotaProject } = readAssistantConfig(env);
  const configuredQuota = overrides.quota || (firestore && authProject && quotaProject);
  const enabled = env.ASSISTANT_ENABLED === '1' && env.ASSISTANT_RUN_DIAGNOSTICS !== '1' &&
    validModel && Boolean(configuredQuota && (overrides.generate || key));
  const verify = enabled ? overrides.verify ?? createFirebaseVerifier(env) : undefined;
  const generate = enabled && verify ? overrides.generate ?? createGeminiModel(key!, model) : undefined;
  const quota = generate ? (overrides.quota ? Promise.resolve(overrides.quota) : quotaBackend(env)) : undefined;
  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  router.post('/assistant', express.json({ limit: MAX_REQUEST_BYTES, strict: true, inflate: false }), async (req, res) => {
    if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'auth' });
    if (!verify || !generate || !quota) return res.status(503).json({ error: 'disabled' });
    const token = /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) return res.status(401).json({ error: 'auth' });
    let input: AssistantRequest;
    try { input = readRequest(req.body); } catch { return res.status(400).json({ error: 'input' }); }

    let uid: string | null;
    try { uid = await verify(token); } catch { return res.status(503).json({ error: 'unavailable' }); }
    if (!uid) return res.status(401).json({ error: 'auth' });
    const redact = (text: string) => text.replaceAll(token, '[removed]').replaceAll(uid, '[removed]')
      .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi, '[email]')
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token]');
    input.message = redact(input.message);
    input.history = input.history.map((turn) => ({ ...turn, text: redact(turn.text) }));
    if (res.destroyed) return;
    let lease: QuotaDecision;
    try {
      const backend = await quota;
      if (!backend) return res.status(503).json({ error: 'disabled' });
      lease = await acquireBeforeDeadline(backend, uid);
    } catch {
      if (!res.destroyed) return res.status(503).json({ error: 'unavailable' });
      return;
    }
    if (res.destroyed) return;
    if (lease.error) return res.status(429).json({ error: lease.error });
    if (Date.now() + generationTimeout >= lease.expiresAt) return res.status(503).json({ error: 'unavailable' });
    const disconnect = new AbortController();
    res.once('close', () => disconnect.abort());
    const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(generationTimeout)]);
    try {
      const data = await answerAssistant(input, generate, signal);
      if (!res.destroyed) res.json(data);
    } catch (error) {
      if (res.destroyed) return;
      const status = (error as { status?: number } | undefined)?.status;
      const invalid = error instanceof SyntaxError || (error instanceof Error && error.message === 'invalid');
      res.status(status === 429 ? 429 : invalid ? 502 : 503).json({
        error: status === 429 ? 'provider-quota' : invalid ? 'response' : 'unavailable',
      });
    } finally {
      // Keep the lease through its deadline when the upstream outcome is unknown after cancellation.
      if (!signal.aborted) { try { await lease.release(); } catch { /* Deadline remains enforced. */ } }
    }
  });
  router.use('/assistant', (_req, res) => res.status(405).json({ error: 'input' }));
  router.use((error: { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const large = error.type === 'entity.too.large';
    res.status(large ? 413 : 400).json({ error: 'input' });
  });
  return { router, close: () => {
    if (!overrides.quota) void quota?.then((backend) => backend?.close()).catch(() => {});
  } };
}

export function createAssistantApp(env = process.env, overrides: Dependencies = {}) {
  const app = express();
  if (env.ASSISTANT_RUN_DIAGNOSTICS === '1') {
    void import('./assistantDiagnostics').then(async ({ diagnosticsTimeoutMs, runAssistantDiagnostics }) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          runAssistantDiagnostics(env),
          new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), diagnosticsTimeoutMs); }),
        ]);
        console.info('Assistant diagnostics', JSON.stringify(result));
      } finally { clearTimeout(timer); }
    }).catch(() => console.warn('Assistant diagnostics: unavailable or timed out.'));
  }
  app.disable('x-powered-by');
  const { router, close } = createAssistantRouter(env, overrides);
  app.use('/api', router);
  app.use('/api', (_req, res) => res.sendStatus(404));
  return { app, close };
}
