import { pantryStockForAmount } from '@/src/lib/pantryLots';
import { useMemo, useState } from 'react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { useRecommendations } from '@/src/context/useRecommendations';
import { getIngredient } from '@/src/data/ingredients';
import { ingredientSubstitutionRules } from '@/src/data/ingredientSubstitutionRules';
import { WEEK_DAYS, MEAL_OPTIONS } from '@/src/data/planner';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeWeekDay, localizeMeal } from '@/src/data/translations';
import { FoodImage } from '@/src/components/common/FoodImage';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import { RecipeStepsDialog } from '@/src/components/recipes/RecipeStepsDialog';
import { Button } from '@/src/components/ui/button';
import { calculateGroceries, groceryNeedLabel, type GroceryNeed } from '@/src/lib/groceryRequirements';
import { createGroceryQuote } from '@/src/lib/menuBudget';
import { getMenuSlots, getRecipeMenuDraft, type MenuEntry } from '@/src/lib/mealPlan';
import { formatMenuWeek } from '@/src/lib/menuWeeks';
import { useCookbook } from '@/src/context/CookbookContext';
import { getSubstituteAmount, getSubstituteStock } from '@/src/lib/recipeSubstitutions';
import { formatIngredientAmount, formatServings } from '@/src/lib/recipePortions';
import { estimateQuantityInUnit, getRecipePriceIndex } from '@/src/lib/recipeServingCost';
import { packCostKopiykas } from '@/src/lib/retailMath';
import type { PlannerRecipe } from '@/src/data/plannerRecipes';
import type { AppRoute } from '@/src/types/navigation';
import { replyDrafts, type Intent, type Reply } from '@/src/lib/assistant/contract';
import { acceptsGenerated, assistantCatalog, compatible, mergeRestrictions, standaloneSubstitutions, verifiedSubstitutions } from '@/src/lib/assistant/food';
import { buildAssistantMenu } from '@/src/lib/assistant/planning';
import { GeneratedRecipeCard } from './GeneratedRecipe';

const panel = 'min-w-0 space-y-3 rounded-xl border border-border bg-background p-4 text-sm [overflow-wrap:anywhere]';
const controls = 'flex flex-wrap items-center gap-2 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal';
const hryvnias = (value: number, language: string) => new Intl.NumberFormat(language, { style: 'currency', currency: 'UAH' }).format(value);

function statusLabel(status: string, t: (uk: string, en: string) => string) {
  return status === 'verified' ? t('За перевіреними цінами', 'Based on verified prices')
    : status === 'reference' ? t('Орієнтовна сума', 'Estimated total')
    : t('Часткова сума · бракує даних', 'Partial total · data is missing');
}

function RecipeShopping({ recipe, servings, onNavigate }: { recipe: PlannerRecipe; servings: number; onNavigate: (route: AppRoute) => void }) {
  const cart = useCart();
  const { t, language } = useSettings();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<boolean>();
  const { selectedStore: store } = cart;
  if (!store) return <div className={panel}>
    <p>{t('Вибери супермаркет у списку покупок, щоб переглянути фасування та ціни.', 'Choose a supermarket in the shopping list to see packs and prices.')}</p>
    <Button variant="outline" onClick={() => onNavigate('/shopping-list')}>{t('Відкрити список покупок', 'Open shopping list')}</Button>
  </div>;
  const pantry = cart.usableStock;
  const groceries = calculateGroceries([{ recipe, servings }], pantry, store, cart.currentPantry);
  const quote = createGroceryQuote(pantry, store)(groceries);
  const items = groceries.purchases;
  const preview = items.map(({ product, quantity }) => ({ id: product.id, quantity }));
  const priceIndex = getRecipePriceIndex(store);
  return <div className={panel}>
    <h4 className="font-serif text-lg font-semibold">{t('Покупки для рецепта', 'Shopping for this recipe')}</h4>
    <p>{store.name} · {formatServings(servings, language)} · {statusLabel(quote.status, t)} {hryvnias(quote.basketUah, language)}</p>
    <ul className="space-y-1">{items.map(({ product, quantity, pack, need }) => <li key={product.id}>
      {t(product.name, product.nameEn ?? product.name)} · {t('потрібно', 'need')} {formatIngredientAmount(need.shortage, language)}
      {' · '}{quantity} × {formatIngredientAmount(pack, language)} · {hryvnias(packCostKopiykas(product.priceUah, quantity) / 100, language)}
      {!priceIndex.get(product.pantryMatchId)?.verified && ' · ' + t('оцінка', 'estimate')}
    </li>)}</ul>
    {groceries.review.length > 0 && <p className="text-muted-foreground">
      {t('Потрібно перевірити вручну', 'Needs manual review')} · {groceries.review.map((need) => groceryNeedLabel(need, language)).join(', ')}
    </p>}
    {!items.length && !groceries.review.length && <p>{t('Домашніх запасів достатньо.', 'The pantry covers this recipe.')}</p>}
    {items.length > 0 && saved !== true && <Button disabled={pending} onClick={async () => {
      setPending(true);
      try { setSaved(await cart.addRecipePurchases(recipe, servings, store.id, preview)); } finally { setPending(false); }
    }}>{t('Підтвердити додавання упаковок', 'Confirm adding packs')}</Button>}
    {saved !== undefined && <p role="status">{saved
      ? t('Упаковки додано до списку покупок.', 'Packs added to the shopping list.')
      : t('Список або запаси змінилися. Перевір оновлений розрахунок.', 'The list or pantry changed. Review the updated preview.')}</p>}
  </div>;
}

function CatalogCard({ recipe, servings, onNavigate }: { recipe: PlannerRecipe; servings?: number; onNavigate: (route: AppRoute) => void }) {
  const { language, t } = useSettings();
  const planner = usePlanner();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<'menu' | 'shopping'>();
  const [status, setStatus] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const title = t(recipe.title, recipe.english.title);
  const draft = getRecipeMenuDraft(recipe, getMenuSlots(planner.selectedDays, planner.selectedMeals), planner.menuEntries, servings ?? planner.plannedServings);
  return <article className={panel}>
    <div className="flex flex-wrap items-start gap-3">
      <FoodImage src={recipe.imageSrc} alt={title} className="size-20 shrink-0 rounded-xl object-cover" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-primary">{t('Рецепт із каталогу', 'Catalog recipe')}</p>
        <h3 className="font-serif text-lg font-semibold">{title}</h3>
        <p className="my-1 text-muted-foreground">{recipe.cookingTimeMinutes} {t('хв', 'min')} · {formatServings(servings ?? recipe.baseServings, language)}</p>
        <p className="text-muted-foreground">{(language === 'uk' ? recipe.ingredients : recipe.english.ingredients).slice(0, 5)
          .map(({ name }) => name).join(', ')}</p>
      </div>
      <FavoriteRecipeButton recipeId={recipe.id} title={title} />
    </div>
    <div className={controls}>
      <Button variant="outline" onClick={() => setOpen(true)}>{t('Відкрити рецепт', 'Open recipe')}</Button>
      <Button variant="ghost" onClick={() => { setAction('menu'); setStatus(undefined); }}>{t('Додати до меню', 'Add to menu')}</Button>
      <Button variant="ghost" onClick={() => setAction('shopping')}>{t('Переглянути покупки', 'Preview shopping')}</Button>
    </div>
    {action === 'menu' && <div className="space-y-2 border-t border-border pt-3">
      <p>{localizeWeekDay(WEEK_DAYS.find(({ id }) => id === draft.day)!, language).fullLabel} · {
        localizeMeal(MEAL_OPTIONS.find(({ id }) => id === draft.meal)!, language).label} · {formatServings(draft.servings, language)}</p>
      <div className={controls}>
        {status !== true && <Button disabled={busy} onClick={async () => {
          const before = planner.menuEntries;
          const entry: MenuEntry = { ...draft, id: crypto.randomUUID(), source: 'manual' };
          setBusy(true);
          try { setStatus(await planner.commitGeneratedMenu(before, [...before, entry])); } finally { setBusy(false); }
        }}>{t('Підтвердити додавання до меню', 'Confirm adding to menu')}</Button>}
        <Button variant="ghost" onClick={() => setAction(undefined)}>{t('Закрити', 'Close')}</Button>
      </div>
      {status !== undefined && <p role="status">{status ? t('Страву додано до меню.', 'Dish added to the menu.')
        : t('Меню змінилося або запис не збережено.', 'The menu changed or the entry could not be saved.')}</p>}
    </div>}
    {action === 'shopping' && <RecipeShopping recipe={recipe} servings={servings ?? planner.plannedServings} onNavigate={onNavigate} />}
    {open && <RecipeStepsDialog recipe={recipe} initialServings={servings} open onOpenChange={setOpen} />}
  </article>;
}

function RequiredGroceries({ needs }: { needs: readonly GroceryNeed[] }) {
  const { language, t } = useSettings();
  const items = new Map<string, { name: string; amounts: Set<string> }>();
  for (const need of needs) {
    if (!need.manualReview && !need.shortage?.value) continue;
    const name = groceryNeedLabel(need, language);
    const key = `${need.pantryId}:${name}`;
    const item = items.get(key) ?? { name, amounts: new Set<string>() };
    item.amounts.add(need.shortage ? formatIngredientAmount(need.shortage, language, 'measured')
      : t('Уточнити кількість', 'Confirm quantity'));
    items.set(key, item);
  }

  return <details className="rounded-xl border border-border px-3 sm:px-4">
    <summary className="min-h-11 cursor-pointer py-3 font-medium">{t('Потрібні покупки', 'Required purchases')}</summary>
    {items.size ? <ul className="divide-y divide-border border-t border-border">
      {[...items].map(([key, { name, amounts }]) => <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
        <span className="min-w-0 font-medium">{name}</span>
        <span className="flex flex-wrap gap-x-2 text-muted-foreground tabular-nums">
          {[...amounts].map((amount) => <span className="whitespace-nowrap" key={amount}>{amount}</span>)}
        </span>
      </li>)}
    </ul> : <p className="border-t border-border py-3 text-muted-foreground">
      {t('Для цього меню немає додаткових покупок.', 'No additional groceries are needed for this menu.')}
    </p>}
  </details>;
}

function MenuPreview({ plan, restrictions, onNavigate }: { plan: NonNullable<Reply['plan']>; restrictions: Reply['restrictions'];
  onNavigate: (route: AppRoute) => void }) {
  const planner = usePlanner(), cart = useCart(), profile = usePersonalization();
  const { language, t } = useSettings();
  const model = useRecommendations(planner.recipeRestrictions, true);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<boolean>();
  const [committed, setCommitted] = useState<ReturnType<typeof buildAssistantMenu>>();
  const { personalCatalog } = useCookbook();
  const calculated = useMemo(() => show && !committed ? buildAssistantMenu(plan, restrictions, planner, cart, profile, model, personalCatalog) : null,
    [show, committed, plan, restrictions, planner, cart, profile, model, personalCatalog]);
  const preview = committed ?? calculated;
  if (!preview) return <Button variant="outline" onClick={() => setShow(true)}>{t('Розрахувати попереднє меню', 'Calculate menu preview')}</Button>;
  const { added, draft, quote, budget, store, coverage, mealsPreview } = preview;
  const existingMeals = mealsPreview.filter(({ complete, dishes }) => complete && dishes.every(({ isNew }) => !isNew)).length;
  const newMeals = mealsPreview.filter(({ complete, dishes }) => complete && dishes.some(({ isNew }) => isNew)).length;
  return <section className={panel}>
    <h3 className="font-serif text-xl font-semibold">{t('Попереднє меню', 'Menu preview')}</h3>
    <p>{formatMenuWeek(preview.menuWeek, language)}</p>
    <p>{store.name} · {t('Бюджет для розрахунку', 'Budget for this preview')} {hryvnias(budget, language)}</p>
    <p>{statusLabel(quote.status, t)} · {hryvnias(quote.amountUah, language)}</p>
    <p>{t('Заповнено прийомів їжі', 'Meal slots filled')} · {coverage.filled}/{coverage.total}</p>
    <p>{t(`Вже заплановано: ${existingMeals} · ${saved ? 'Додано' : 'Запропоновано'}: ${newMeals}`,
      `Already planned: ${existingMeals} · ${saved ? 'Added' : 'Proposed'}: ${newMeals}`)}</p>
    {preview.existingIncompatible > 0 && <p role="alert" className="rounded-lg bg-secondary p-3">
      {t(`${preview.existingIncompatible} наявних страв не відповідають обмеженням із запиту. Перевір їх у тижневому меню.`,
        `${preview.existingIncompatible} existing dishes do not match the requested restrictions. Review them in the weekly menu.`)}
    </p>}
    {quote.status !== 'verified' && <p className="text-muted-foreground">{t('Перевір упаковки та джерела цін перед покупкою.',
      'Check pack sizes and price sources before shopping.')}</p>}
    {coverage.filled < coverage.total && <ul className="space-y-1 text-muted-foreground">
      {coverage.counts.budget > 0 && <li>{t('Для частини прийомів їжі потрібно збільшити бюджет або спланувати менше днів.',
        'Increase the budget or plan fewer days to fill more of the meal slots.')}</li>}
      {coverage.counts.pricing > 0 && <li>{t('Для частини варіантів бракує цін. Перевір іншу мережу або вибери страву вручну.',
        'Some options have missing prices. Check another supermarket or choose a dish manually.')}</li>}
      {coverage.counts.restrictions > 0 && <li>{t('Для частини прийомів їжі немає сумісних страв за вибраного часу, техніки та харчових обмежень.',
        'Some meal slots have no eligible dishes for the cooking time, appliances and dietary restrictions.')}</li>}
      {coverage.counts.replace > 0 && <li>{t('Наявні страви з конфліктами можна відредагувати в меню.', 'Review conflicting dishes in the menu.')}</li>}
    </ul>}
    <ul aria-label={t('Прийоми їжі в попередньому меню', 'Meals in the preview')} className="divide-y divide-border border-y border-border">
      {mealsPreview.map(({ day, meal, complete, dishes }) => <li key={`${day}/${meal}`} className="space-y-1 py-2">
        <h4 className="font-medium">{localizeWeekDay(WEEK_DAYS.find((item) => item.id === day)!, language).fullLabel} · {
          localizeMeal(MEAL_OPTIONS.find((item) => item.id === meal)!, language).label}</h4>
        {dishes.length ? <ul className="space-y-1">{dishes.map(({ entry, isNew }) => {
          const recipe = assistantCatalog.get(entry.recipeId) ?? personalCatalog.get(entry.recipeId);
          return <li key={entry.id} className="flex flex-wrap items-baseline gap-x-2">
            <span>{recipe ? t(recipe.title, recipe.english.title) : t('Рецепт недоступний', 'Recipe unavailable')}</span>
            <span className="text-muted-foreground">{formatServings(entry.servings, language)} · {isNew
              ? saved ? t('Додано', 'Added') : t('Запропоновано', 'Proposed')
              : t('Вже заплановано', 'Already planned')}</span>
          </li>;
        })}</ul> : <p className="text-muted-foreground">{t('Не заплановано', 'Not planned')}</p>}
        {dishes.length > 0 && !complete && <p className="text-muted-foreground">{t('Цей прийом їжі потрібно доповнити або перевірити у тижневому меню.',
          'Complete or review this meal in the weekly menu.')}</p>}
      </li>)}
    </ul>
    <RequiredGroceries needs={preview.groceries.needs} />
    {added.length > 0 && saved !== true && <div className={controls}>
      <Button disabled={busy || quote.unresolved > 0 || quote.amountUah > budget} onClick={async () => {
        setBusy(true);
        try {
          const ok = await planner.commitGeneratedMenu(planner.menuEntries, draft, plan.budget);
          if (ok) setCommitted(preview);
          setSaved(ok);
        } finally { setBusy(false); }
      }}>{t('Підтвердити додавання страв', 'Confirm adding dishes')}</Button>
      <Button variant="ghost" onClick={() => setShow(false)}>{t('Скасувати', 'Cancel')}</Button>
    </div>}
    {saved !== undefined && <p role="status">{saved ? t('Меню збережено. Список покупок оновлено.', 'Menu saved. The shopping list is updated.')
      : t('Меню змінилося або запис не збережено.', 'The menu changed or could not be saved.')}</p>}
    {saved && <Button variant="outline" onClick={() => onNavigate('/menu')}>{t('Відкрити меню', 'Open menu')}</Button>}
  </section>;
}

function BasketOverview({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { t, language } = useSettings();
  const { storeComparison, customItems } = useCart();
  return <section className={panel}>
    <h3 className="font-serif text-xl font-semibold">{t('Порівняння поточного кошика', 'Current basket comparison')}</h3>
    {!storeComparison.requestedCount ? <p>{t('Список покупок поки порожній.', 'The shopping list is empty.')}</p> :
      <ul className="space-y-1">{storeComparison.quotes.map((quote) => <li key={quote.storeId} className="flex flex-wrap justify-between gap-x-2">
        <span className="font-medium">{SUPERMARKETS.find(({ id }) => id === quote.storeId)?.name}</span>
        <span>{quote.pricedCount ? hryvnias(quote.totalUah, language) : t('Немає цін', 'No prices')} · {
          quote.verifiedCount} {t('перевірено', 'verified')} · {quote.referenceCount} {t('оцінок', 'estimates')} · {
          quote.missing} {t('пропущено', 'missing')}{quote.lastCheckedOn && ' · ' + quote.lastCheckedOn}</span>
      </li>)}</ul>}
    {storeComparison.cheapestUah !== null && <p>
      {t('Найменша сума серед порівнюваних кошиків з однаковим покриттям', 'Lowest total among comparable baskets with the same coverage')}
      {' · '}{hryvnias(storeComparison.cheapestUah, language)}
    </p>}
    {customItems.length > 0 && <p className="text-muted-foreground">{t('Власні позиції без магазинних цін у сумі не враховано.',
      'Custom items without store prices are excluded from the totals.')}</p>}
    <Button variant="outline" onClick={() => onNavigate('/shopping-list')}>{t('Відкрити список і порівняння', 'Open list and comparison')}</Button>
  </section>;
}

function Substitutions({ reply }: { reply: Reply }) {
  const { language, t } = useSettings();
  const { recipeRestrictions } = usePlanner();
  const cart = useCart();
  const filters = mergeRestrictions(recipeRestrictions, reply.restrictions);
  const pantry = cart.usableStock;
  const general = (reply.ingredientSubstitutions ?? []).flatMap((id) => {
    const rule = ingredientSubstitutionRules.find((item) => item.id === id);
    return rule ? standaloneSubstitutions([rule.from], filters).filter((item) => item.id === id) : [];
  });
  const matching = (reply.substitution ?? []).flatMap(({ recipeId, index, ruleId }) => {
    const recipe = assistantCatalog.get(recipeId);
    if (!recipe || !compatible(recipe, filters)) return [];
    const verified = verifiedSubstitutions(recipe, filters).find((item) => item.index === index && item.rule.id === ruleId);
    if (!verified) return [];
    return [{ recipe, index, rule: verified.rule }];
  });
  if (!matching.length && !general.length) return null;
  return <div className="space-y-2">{general.map((rule) => <section className={panel} key={rule.id}>
    <h3 className="font-semibold">{rule.name[language]}</h3>
    <p>{t('Пропорція за вагою або об’ємом відповідно до рецепта', 'Ratio by weight or volume as specified in the recipe')}
      {' · '}{rule.ratio}:1</p>
    <p><span className="font-medium">{t('Коли підходить: ', 'Works for: ')}</span>{rule.context[language]}</p>
    <p><span className="font-medium">{t('Не використовуйте для: ', 'Do not use for: ')}</span>{rule.notFor[language]}</p>
    <p>{rule.instructions[language]}</p><p>{rule.effect[language]}</p>
    {rule.method && <p className="font-medium">{rule.method[language]}</p>}
    {rule.safety && <p className="font-medium">{rule.safety[language]}</p>}
  </section>)}{matching.map(({ recipe, index, rule }) => {
    const from = getIngredient(rule.from)!, to = getIngredient(rule.to)!;
    const amount = getSubstituteAmount(recipe.ingredients[index].amount!, rule);
    const stock = getSubstituteStock(amount, pantryStockForAmount(cart.pantryLots, rule.to, amount, cart.pantryDay, pantry[rule.to]));
    const price = cart.selectedStore ? getRecipePriceIndex(cart.selectedStore).get(rule.to) : undefined;
    const quantity = price?.pack && estimateQuantityInUnit(rule.to, amount, price.pack.unit);
    return <div className={panel} key={rule.id + index}>
      <h3 className="font-semibold">{t(from.label, from.labelEn)} → {t(to.label, to.labelEn)} · {formatIngredientAmount(amount, language)}</h3>
      <p className="text-muted-foreground">{formatServings(recipe.baseServings, language)}</p>
      <p>{rule.instructions[language]}</p><p>{rule.effect[language]}</p>
      {rule.method && <p className="font-medium">{rule.method[language]}</p>}
      {rule.safety && <p className="font-medium">{rule.safety[language]}</p>}
      <p>{stock.kind === 'enough' ? t('Запасу вистачає.', 'Enough in the pantry.') : t('Перевір доступну кількість.', 'Check the available quantity.')}</p>
      {price?.pack && typeof quantity === 'number' && <p>{t('Орієнтовна вартість потрібної кількості', 'Estimated cost of amount used')}
        {' · '}{hryvnias(quantity / price.pack.value * price.priceUah, language)}</p>}
    </div>;
  })}</div>;
}

export function AssistantActions({ reply, intent, onNavigate }: { reply: Reply; intent: Intent; onNavigate: (route: AppRoute) => void }) {
  const { t } = useSettings();
  const { recipeRestrictions } = usePlanner();
  const { saveAiRecipe } = useCookbook();
  const restrictions = mergeRestrictions(recipeRestrictions, reply.restrictions);
  const cards = reply.recipeIds.flatMap((id) => {
    const recipe = assistantCatalog.get(id);
    const matched = recipe && compatible(recipe, recipeRestrictions, reply.restrictions, mergeRestrictions(recipeRestrictions, reply.restrictions));
    return matched ? [matched] : [];
  });
  const drafts = replyDrafts(reply).filter((recipe) => acceptsGenerated(recipe, restrictions));
  const visibleCount = cards.length + drafts.length;
  return <div className="space-y-3">
    {reply.requestedRecipeCount !== undefined && <p className="text-sm text-muted-foreground">
      {visibleCount < reply.requestedRecipeCount
        ? t(`Вдалося показати ${visibleCount} із ${reply.requestedRecipeCount} запитаних рецептів.`,
          `Showing ${visibleCount} of ${reply.requestedRecipeCount} requested recipes.`)
        : t(`Показано рецептів: ${visibleCount}.`, `Recipes shown: ${visibleCount}.`)}
    </p>}
    {cards.length > 0 && reply.catalogFallback && <h3 className="text-sm font-semibold">
      {t('Найближчі рецепти з каталогу', 'Closest recipes in the catalog')}
    </h3>}
    {cards.map((recipe) => <CatalogCard recipe={recipe} servings={reply.servings} key={recipe.id} onNavigate={onNavigate} />)}
    {drafts.map((generated) =>
      <GeneratedRecipeCard recipe={generated} key={generated.title} restrictions={restrictions} onOpenCookbook={() => onNavigate('/cookbook')}
        onSave={saveAiRecipe} />)}
    {intent === 'plan' && (reply.plan ? <MenuPreview plan={reply.plan} restrictions={reply.restrictions} onNavigate={onNavigate} /> :
      <p>{t('Вкажи кількість днів або прийоми їжі, які потрібно запланувати.', 'Tell me how many days or which meals to plan.')}</p>)}
    {intent === 'shopping' && <BasketOverview onNavigate={onNavigate} />}
    {intent === 'substitute' && <Substitutions reply={reply} />}
    {!cards.length && !drafts.length && (reply.recipeIds.length || replyDrafts(reply).length) > 0 &&
      <p className="text-sm text-muted-foreground">{t('Картки приховано через твої поточні харчові обмеження.',
        'Cards are hidden because of your current dietary restrictions.')}</p>}
  </div>;
}
