import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChefHat, ChevronDown, History, LockKeyhole, Plus, Send, Square } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useCart } from '@/src/context/CartContext';
import { useCookbook } from '@/src/context/CookbookContext';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useRecommendations } from '@/src/context/useRecommendations';
import { useSettings } from '@/src/context/SettingsContext';
import { useStoredUserState } from '@/src/context/useStoredUserState';
import { getIngredient } from '@/src/data/ingredients';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import { isPantryExpired } from '@/src/lib/pantryDetails';
import { intents, MAX_MESSAGE, MAX_TURNS, readReply, replyDrafts, type Intent, type Reply, type Turn } from '@/src/lib/assistant/contract';
import { assistantCatalog, compatible, inferIntent, rankAssistantCandidates, scaleGeneratedRecipe } from '@/src/lib/assistant/food';
import { asksForNewRecipe, asksToScale, isRecipeFollowUp } from '@/src/lib/assistant/query';
import { formatServings } from '@/src/lib/recipePortions';
import { assistantHistorySchema, type Conversation, type ConversationMessage } from '@/src/lib/assistant/storage';
import type { AppRoute } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { AssistantActions } from '@/src/components/assistant/AssistantActions';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary';
const examples = {
  ideas: ['Що швидко приготувати з картоплі?', 'What can I cook quickly with potatoes?'],
  recipe: ['Як спростити приготування цього рецепта?', 'How can I simplify this recipe?'],
  substitute: ['Чим замінити інгредієнт у цьому рецепті?', 'What can I use instead in this recipe?'],
  plan: ['Склади вечері на п’ять днів для двох людей до 1500 грн.', 'Plan five dinners for two people under 1500 UAH.'],
  shopping: ['Як оптимізувати мій список покупок?', 'How can I optimize my shopping list?'],
} satisfies Record<Intent, [string, string]>;
const errorMessages: Record<string, [string, string]> = {
  auth: ['Увійди та підтвердь електронну пошту, щоб скористатися помічником.', 'Sign in and verify your email to use the assistant.'],
  disabled: ['Помічник наразі недоступний. Рецепти та планувальник працюють у звичайному режимі.', 'The assistant is currently unavailable. Recipes and the planner are still available.'],
  offline: ['Немає підключення до інтернету.', 'There is no internet connection.'],
  rate: ['Зачекай, поки завершиться попередній запит, і спробуй знову за хвилину.', 'Let the previous request finish and try again in a minute.'],
  quota: ['Денний ліміт запитів вичерпано. Спробуй знову завтра.', 'The daily request limit has been reached. Try again tomorrow.'],
  'provider-quota': ['Ліміт Gemini для помічника тимчасово вичерпано. Спробуй трохи пізніше.', 'The assistant’s Gemini limit is temporarily used up. Try again a little later.'],
  'provider-unavailable': ['Сервіс Gemini зараз недоступний або перевантажений. Спробуй ще раз за хвилину.', 'Gemini is unavailable or overloaded right now. Try again in a minute.'],
  model: ['Gemini не прийняв запит помічника. Це помилка налаштування, а не твого повідомлення — повідом код запиту власниці застосунку.', 'Gemini did not accept the assistant’s request. This is a setup problem, not your message — share the request code with the app owner.'],
  timeout: ['Помічник не встиг відповісти вчасно. Спробуй ще раз або спрости запит.', 'The assistant did not answer in time. Try again or simplify the request.'],
  response: ['Помічник повернув відповідь, яку не вдалося перевірити.', 'The assistant returned a response that could not be checked.'],
  blocked: ['Gemini відмовився відповідати на цей запит. Переформулюй його.', 'Gemini declined to answer this request. Rephrase it.'],
  'auth-service': ['Не вдалося перевірити вхід: сервіс авторизації тимчасово недоступний. Спробуй ще раз.', 'Sign-in could not be checked: the authentication service is temporarily unavailable. Try again.'],
  'quota-service': ['Сервіс обліку запитів тимчасово недоступний. Спробуй ще раз за хвилину.', 'The request limit service is temporarily unavailable. Try again in a minute.'],
  config: ['Помічник налаштований не повністю. Повідом код запиту власниці застосунку.', 'The assistant is not fully configured. Share the request code with the app owner.'],
  input: ['Скороти повідомлення і повтори спробу.', 'Shorten the message and try again.'],
  unavailable: ['Тимчасова помилка сервера помічника. Спробуй ще раз.', 'A temporary assistant server error. Try again.'],
};

function newConversation(): Conversation {
  return { id: crypto.randomUUID(), title: '', messages: [] };
}
function initialPrompt(): { intent?: Intent; recipe?: PlannerRecipe } {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('intent') as Intent;
  return { intent: intents.includes(mode) ? mode : undefined, recipe: assistantCatalog.get(params.get('recipe') ?? '') };
}

export function AssistantPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { user, status } = useAuth();
  const { t } = useSettings();
  if (status !== 'authenticated' || !user) return (
    <section className="mx-auto max-w-xl space-y-4 px-4 py-12 sm:px-6">
      <ChefHat className="size-8 text-primary" aria-hidden="true" />
      <h1 className="font-serif text-4xl font-semibold">{t('Кулінарний помічник', 'Cooking assistant')}</h1>
      <p className="text-muted-foreground">{t(...errorMessages.auth)}</p>
      <Button onClick={() => onNavigate('/account')}>{t('Відкрити профіль', 'Open profile')}</Button>
      <Button variant="ghost" onClick={() => onNavigate('/recipes')}>{t('Переглянути рецепти', 'Browse recipes')}</Button>
    </section>
  );
  return <AssistantChat key={user.uid} token={() => user.getIdToken()} onNavigate={onNavigate} />;
}

function AssistantChat({ token, onNavigate }: { token: () => Promise<string>; onNavigate: (route: AppRoute) => void }) {
  const { t, language } = useSettings();
  const cart = useCart();
  const planner = usePlanner();
  const { cookbook } = useCookbook();
  const profile = usePersonalization();
  const recommendations = useRecommendations(planner.recipeRestrictions);
  const [history, updateHistory] = useStoredUserState(assistantHistorySchema);
  const [selected, setSelected] = useState(initialPrompt);
  const [chat, setChat] = useState(newConversation);
  const [input, setInput] = useState(() => selected.intent === 'ideas'
    ? t('Що можна приготувати з продуктів у холодильнику?', 'What can I cook with the ingredients in my pantry?')
    : selected.intent ? t(...examples[selected.intent]) : '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // The server's request id for the failed request, shown so the owner can find it in Cloud Run Logs.
  const [errorCode, setErrorCode] = useState<string>();
  const [rename, setRename] = useState(false);
  const [confirmHistory, setConfirmHistory] = useState<'disable' | 'clear' | 'delete'>();
  const [savedFeedback, setSavedFeedback] = useState(false);
  const running = useRef<AbortController | null>(null);
  const retryPrompt = useRef<{ text: string; replaceLast: boolean } | undefined>(undefined);
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => {
    if (chat.messages.length) bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [chat.messages.length, busy]);

  async function persist(next: Conversation, force = false) {
    setChat(next);
    if ((!history.enabled && !force) || !next.messages.length) return;
    const result = await updateHistory((previous) => !previous.enabled ? previous : {
      enabled: true,
      items: [next, ...previous.items.filter(({ id }) => id !== next.id)].slice(0, 15),
    });
    setSavedFeedback(!result.items.some((item) => item === next));
  }

  function selectChat(next: Conversation) {
    running.current?.abort();
    running.current = null;
    setBusy(false);
    setChat(next);
    setRename(false);
    setSelected({});
    setInput('');
    setError(undefined);
    retryPrompt.current = undefined;
  }

  async function submit(prompt: string, retry = false) {
    const message = prompt.trim();
    if (running.current || !message || message.length > MAX_MESSAGE) return;
    retryPrompt.current = { text: message, replaceLast: retry };
    const last = chat.messages.at(-1);
    const inferred = inferIntent(message);
    const intent = retry && last ? last.intent : inferred === 'ideas' ? selected.intent ?? inferred : inferred;
    const before = retry ? chat.messages.slice(0, -1) : chat.messages;
    const previous = [...before].reverse().find(({ reply }) => reply && (reply.recipeIds.length > 0 || replyDrafts(reply).length > 0));
    const servings = asksToScale(message);
    const recipeId = asksForNewRecipe(message) ? undefined : retry ? last?.recipeId
      : selected.recipe?.id ?? (isRecipeFollowUp(message) && (consent || previous?.personalized === false) ? previous?.reply?.recipeIds[0] : undefined);
    const previousDrafts = previous?.reply ? replyDrafts(previous.reply) : [];
    const scaleSource = previous?.reply ?? (recipeId ? {
      recipeIds: [recipeId], restrictions: planner.recipeRestrictions,
    } : undefined);
    if (servings && scaleSource) {
      const generatedRecipes = previousDrafts.map((recipe) => scaleGeneratedRecipe(recipe, servings, language));
      const reply: Reply = { recipeIds: scaleSource.recipeIds, restrictions: scaleSource.restrictions, servings,
        generatedRecipes: generatedRecipes.length ? generatedRecipes : undefined,
        answer: t('Кількості перераховано для кожного рецепта нижче.', 'The amounts are scaled for each recipe below.') +
          ' · ' + formatServings(servings, language) };
      const row: ConversationMessage = { text: message, intent: 'recipe', reply, recipeId, personalized: previous?.personalized };
      setSelected({});
      setInput('');
      setError(undefined);
      retryPrompt.current = undefined;
      await persist({ ...chat, title: chat.title || message.slice(0, 80), messages: [...before, row].slice(-24) });
      return;
    }
    if (!navigator.onLine) { setErrorCode(undefined); setError('offline'); return; }
    const row: ConversationMessage = { text: message, intent, recipeId, personalized: consent };
    const next = { ...chat, title: chat.title || message.slice(0, 80), messages: [...before, row].slice(-24) };
    const controller = new AbortController();
    running.current = controller;
    retryPrompt.current = { text: message, replaceLast: true };
    setBusy(true);
    setError(undefined);
    setErrorCode(undefined);
    setInput('');
    void persist(next);

    const recent: Turn[] = before.flatMap(({ text, reply, personalized }) => !reply ? [] : [
      { role: 'user' as const, text }, ...(consent || personalized === false ? [{ role: 'assistant' as const, text: reply.answer }] : []),
    ]).slice(-MAX_TURNS);
    const candidates = consent && (intent === 'ideas' || intent === 'recipe' || intent === 'substitute')
      ? rankAssistantCandidates(message, (recipe) => recommendations.evaluate(recipe)?.score ?? null) : [];
    const candidateIngredients = new Set(candidates.flatMap((id) => assistantCatalog.get(id)?.pantryIds ?? []));
    const available = cart.pantryLots ? Object.values(cart.pantryLots).flatMap((lot) =>
      !lot.depleted && lot.ingredientId && !isPantryExpired(lot.expiresOn, cart.pantryDay) && (!lot.acquiredOn || lot.acquiredOn <= cart.pantryDay)
        ? [{ ingredient: lot.ingredientId, ...lot.stock, expiresOn: lot.expiresOn ?? undefined }] : [])
      : Object.entries(cart.usableStock).filter(([id]) => getIngredient(id))
        .map(([ingredient, stock]) => ({ ingredient, ...stock, expiresOn: cart.pantryDetails[ingredient]?.expiresOn ?? undefined }));
    const requestedStock = available
      .sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
      .filter(({ ingredient }) => intent === 'ideas' || intent === 'plan' || candidateIngredients.has(ingredient)).slice(0, 24);
    const context = consent ? {
      restrictions: planner.recipeRestrictions,
      ...(intent !== 'shopping' ? { pantry: requestedStock } : {}),
      ...(intent === 'plan' ? { ...planner.diners, servings: planner.plannedServings, budget: planner.weeklyBudget,
        menu: [...new Set(planner.menuEntries.map(({ recipeId }) => recipeId).filter((id) => assistantCatalog.has(id)))].slice(0, 14) } : {}),
      ...(intent === 'ideas' ? { favorites: cookbook.favoriteIds.filter((id) => candidates.includes(id)).slice(0, 12),
        liked: profile.food.favorites.filter((id) => candidateIngredients.has(id)).slice(0, 12) } : {}),
      ...((intent === 'plan' || intent === 'ideas') ? { goals: { kcal: profile.goals.kcal, proteinG: profile.goals.proteinG,
        fatG: profile.goals.fatG, carbsG: profile.goals.carbsG } } : {}),
    } : undefined;
    // A locally personalized rank can implicitly reveal a preference. Without consent, retrieval is server-side and generic.
    const clientDeadline = AbortSignal.timeout(39_000);
    try {
      const idToken = await token();
      if (controller.signal.aborted) return;
      const response = await fetch('/api/assistant', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + idToken },
        body: JSON.stringify({ message, intent, language, history: recent, recipeId,
          candidates: consent ? candidates : [], context }),
        // Longer than the server's own budget (quota 3 s + model 30 s), so the server's precise error arrives first.
        signal: AbortSignal.any([controller.signal, clientDeadline]),
      });
      const data = await response.json().catch(() => null);
      if (running.current !== controller || controller.signal.aborted) return;
      const code = response.headers.get('x-request-id') ?? (typeof data?.requestId === 'string' ? data.requestId : null);
      setErrorCode(code && /^[0-9a-f]{12}$/.test(code) ? code : undefined);
      if (!response.ok) {
        const known = typeof data?.error === 'string' && data.error in errorMessages ? data.error : undefined;
        setError(known ?? (response.status === 404 ? 'disabled' : response.status === 429 ? 'rate' : response.status === 504 ? 'timeout' : 'unavailable'));
        return;
      }
      if (!data) { setError('disabled'); return; }
      let reply;
      try { reply = readReply(data); } catch { setError('response'); return; }
      setSelected({});
      await persist({ ...next, messages: [...before, { ...row, reply }].slice(-24) });
    } catch {
      if (!controller.signal.aborted && running.current === controller) {
        setErrorCode(undefined);
        setError(!navigator.onLine ? 'offline' : clientDeadline.aborted ? 'timeout' : 'unavailable');
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        setBusy(false);
      }
    }
  }

  function stop() {
    running.current?.abort();
    running.current = null;
    setBusy(false);
    setError('stopped');
  }

  function send(event: FormEvent) {
    event.preventDefault();
    void submit(input);
  }

  async function changeHistory() {
    const action = confirmHistory;
    const result = await updateHistory((previous) => action === 'disable' ? { enabled: false, items: [] }
      : action === 'clear' ? { ...previous, items: [] }
        : { ...previous, items: previous.items.filter(({ id }) => id !== chat.id) });
    const failed = action === 'disable' ? result.enabled : action === 'clear' ? result.items.length > 0
      : result.items.some(({ id }) => id === chat.id);
    setSavedFeedback(failed);
    if (!failed && action !== 'disable') selectChat(newConversation());
    setConfirmHistory(undefined);
  }

  const recipe = selected.recipe && compatible(selected.recipe, planner.recipeRestrictions) ? selected.recipe : null;
  return <section className="mx-auto max-w-[1120px] px-4 py-7 sm:px-6 sm:py-10">
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
      <div className="min-w-0">
        <h1 className="flex items-center gap-3 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
          <ChefHat className="size-7 shrink-0 text-primary" aria-hidden="true" />{t('Кулінарний помічник', 'Cooking assistant')}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('Кулінарні поради, рецепти та планування зі «Смакотою».',
          'Cooking advice, recipes and meal planning with Smakota.')}</p>
      </div>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => selectChat(newConversation())}>
        <Plus className="size-4" aria-hidden="true" />{t('Нова розмова', 'New conversation')}
      </Button>
    </div>

    <div className="grid min-w-0 gap-5 md:grid-cols-[215px_minmax(0,1fr)]">
      <aside className="min-w-0">
        <details className="group rounded-xl border border-border bg-secondary/60 px-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <History className="size-4 shrink-0" aria-hidden="true" />{t('Історія розмов', 'Conversation history')}
            <ChevronDown className="ml-auto size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-2 border-t border-border py-3 text-sm">
            <p className="text-muted-foreground">{t('Історія доступна для цього акаунта в цьому браузері.', 'History is available for this account in this browser.')}</p>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={history.enabled} onChange={async () => {
                if (history.enabled) { setConfirmHistory('disable'); return; }
                const result = await updateHistory((before) => ({ ...before, enabled: true }));
                if (result.enabled) await persist(chat, true);
                else setSavedFeedback(true);
              }} />{t('Зберігати історію', 'Save history')}
            </label>
            {history.items.map((item) => <Button key={item.id} type="button" variant={chat.id === item.id ? 'secondary' : 'ghost'}
              className="h-auto min-h-11 w-full justify-start whitespace-normal text-left [overflow-wrap:anywhere]"
              onClick={() => selectChat(item)}>{item.title}</Button>)}
            {!!history.items.length && <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => setConfirmHistory('clear')}>
              {t('Очистити історію', 'Clear history')}
            </Button>}
            {confirmHistory && confirmHistory !== 'delete' && <div className="space-y-2 rounded-xl bg-background p-3">
              <p>{confirmHistory === 'disable' ? t('Вимкнути збереження і видалити історію з цього браузера?', 'Disable saving and delete the history from this browser?')
                : t('Видалити всі розмови?', 'Delete every conversation?')}</p>
              <Button type="button" variant="outline" onClick={() => void changeHistory()}>{t('Підтвердити', 'Confirm')}</Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmHistory(undefined)}>{t('Скасувати', 'Cancel')}</Button>
            </div>}
          </div>
        </details>
      </aside>

      <div className="min-w-0 space-y-4">
        {chat.title && <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
          {rename ? <form className="flex w-full flex-wrap gap-2" onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('title');
            if (typeof value === 'string' && value.trim()) void persist({ ...chat, title: value.trim().slice(0, 90) });
            setRename(false);
          }}>
            <input name="title" aria-label={t('Назва розмови', 'Conversation title')} className={field + ' flex-1 basis-40'}
              defaultValue={chat.title} maxLength={90} required autoFocus />
            <Button type="submit">{t('Зберегти', 'Save')}</Button>
            <Button type="button" variant="ghost" onClick={() => setRename(false)}>{t('Скасувати', 'Cancel')}</Button>
          </form> : <h2 className="min-w-0 flex-1 font-serif text-lg font-semibold [overflow-wrap:anywhere]">{chat.title}</h2>}
          {!rename && <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => setRename(true)}>
            {t('Перейменувати', 'Rename')}
          </Button>}
          {history.items.some(({ id }) => id === chat.id) && <Button type="button" variant="ghost" disabled={busy}
            onClick={() => setConfirmHistory('delete')}>{t('Видалити розмову', 'Delete conversation')}</Button>}
          {confirmHistory === 'delete' && <div className="flex w-full flex-wrap items-center gap-2 text-sm">
            <p>{t('Видалити цю розмову?', 'Delete this conversation?')}</p>
            <Button type="button" variant="outline" onClick={() => void changeHistory()}>{t('Підтвердити видалення', 'Confirm deletion')}</Button>
            <Button type="button" variant="ghost" onClick={() => setConfirmHistory(undefined)}>{t('Скасувати', 'Cancel')}</Button>
          </div>}
        </div>}
        {savedFeedback && <p role="alert" className="text-sm">{t('Не вдалося зберегти історію в браузері.', 'Could not save history in this browser.')}</p>}
        {recipe && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary px-3 py-2 text-sm [overflow-wrap:anywhere]">
          <p>{t('Рецепт', 'Recipe')} · {t(recipe.title, recipe.english.title)}</p>
          <Button type="button" variant="ghost" onClick={() => setSelected({})}>{t('Прибрати рецепт', 'Remove recipe context')}</Button>
        </div>}
        {!chat.messages.length && <div className="grid gap-2 sm:grid-cols-3">
          {(['ideas', 'plan', 'shopping'] as const).map((intent) => <button key={intent} type="button"
            className="min-h-14 rounded-xl border border-border bg-background p-3 text-left text-sm text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => { setSelected({ ...selected, intent }); setInput(t(...examples[intent])); composer.current?.focus(); }}>
            {t(...examples[intent])}
          </button>)}
        </div>}
        <div className="space-y-4" aria-label={t('Повідомлення розмови', 'Conversation messages')}>
          {chat.messages.map(({ text, reply, intent }, index) => <div className="min-w-0 space-y-3" key={index}>
            <p className="ml-auto w-fit max-w-[94%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-secondary px-4 py-3 text-sm [overflow-wrap:anywhere]">{text}</p>
            {reply && <div className="space-y-3 rounded-2xl border border-border px-3 py-4 sm:p-5">
              <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{reply.answer}</p>
              {reply.sections?.map(({ title, items }, sectionIndex) => <section key={sectionIndex}
                className="min-w-0 space-y-2 rounded-xl bg-secondary/60 p-3 text-sm [overflow-wrap:anywhere] sm:p-4">
                <h3 className="font-semibold">{title}</h3>
                <ol className="list-decimal space-y-1.5 pl-5 leading-relaxed">
                  {items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}
                </ol>
              </section>)}
              <AssistantActions reply={reply} intent={intent} onNavigate={onNavigate} />
            </div>}
          </div>)}
        </div>
        <div ref={bottom} />
        {busy && <p role="status" className="text-sm text-primary">{t('Готуємо відповідь…', 'Preparing a reply…')}</p>}
        {error && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-secondary p-3 text-sm">
          <p role={error === 'stopped' ? 'status' : 'alert'}>{error === 'stopped' ? t('Генерацію зупинено.', 'Generation stopped.')
            : t(...(errorMessages[error] ?? errorMessages.unavailable))}
            {error !== 'stopped' && errorCode && <span className="ml-1 text-muted-foreground">
              {t('Код запиту:', 'Request code:')} <code className="select-all font-mono">{errorCode}</code></span>}</p>
          {retryPrompt.current && !['auth', 'disabled', 'config', 'quota'].includes(error) && <Button className="min-h-11" type="button" variant="outline"
            onClick={() => {
              const attempt = retryPrompt.current;
              if (attempt) void submit(attempt.text, attempt.replaceLast);
            }}>{t('Повторити', 'Try again')}</Button>}
        </div>}
        <form onSubmit={send} className="space-y-3 rounded-2xl border border-border bg-background p-3 sm:p-4">
          <label className="block text-sm font-medium">
            {t('Твоє запитання', 'Your question')}
            <textarea ref={composer} value={input} maxLength={MAX_MESSAGE} rows={3} className={field + ' mt-1.5 resize-y'}
              onChange={(event) => { setInput(event.target.value); if (selected.intent && !selected.recipe) setSelected({}); }}
              placeholder={t('Запитай про рецепт, покупки чи меню…', 'Ask about a recipe, groceries or a menu…')} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              {t('Врахувати мої дані', 'Use my context')}
            </label>
            {busy ? <Button type="button" className="min-h-11" variant="outline" onClick={stop}>
              <Square className="size-4" aria-hidden="true" />{t('Зупинити', 'Stop')}
            </Button> : <Button type="submit" className="min-h-11" disabled={!input.trim()}>
              <Send className="size-4" aria-hidden="true" />{t('Надіслати', 'Send')}
            </Button>}
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-2">
              <LockKeyhole className="size-4 shrink-0" aria-hidden="true" />{t('Які дані надсилаються в Gemini?', 'What is sent to Gemini?')}
            </summary>
            <p className="pb-2">{t('Gemini отримує запит і до трьох попередніх обмінів. Якщо ввімкнути контекст, помічник може врахувати потрібні для запиту запаси, терміни придатності, обмеження, вподобання, обране, сім’ю, бюджет, цілі та меню. Ніколи не вводь пароль чи інші чутливі дані.',
              'Gemini receives the request and up to three previous exchanges. If context is enabled, the assistant may use relevant stock, expiry dates, dietary restrictions, preferences, favorites, household, budget, goals and menu. Never enter a password or other sensitive details.')}</p>
          </details>
        </form>
      </div>
    </div>
  </section>;
}
