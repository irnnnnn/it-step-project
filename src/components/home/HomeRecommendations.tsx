import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, EyeOff, RotateCcw } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { usePersonalization } from '@/src/context/PersonalizationContext';
import { useRecommendations } from '@/src/context/useRecommendations';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { getIngredient } from '@/src/data/ingredients';
import { applyRecipeSubstitutions, type RecipeSubstitutionChoices } from '@/src/lib/recipeSubstitutions';
import { groupRecommendations, type Recommendation, type RecommendationSection } from '@/src/lib/recommendations';
import type { RecipeRestrictions } from '@/src/lib/recipeMatching';
import type { RecipeSummary } from '@/src/types/navigation';
import { formatIngredientAmount, formatServings } from '@/src/lib/recipePortions';
import { FoodImage } from '@/src/components/common/FoodImage';
import { Button } from '@/src/components/ui/button';
import { FavoriteRecipeButton } from '@/src/components/recipes/FavoriteRecipeButton';
import { RecipeGoalContribution } from '@/src/components/recipes/RecipeGoalContribution';
import { useCart } from '@/src/context/CartContext';

const previousDay = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);

const headings = {
  leftovers: ['Уже приготовано — залишилось розігріти', 'Already cooked — just reheat'],
  expiring: ['Використай продукти, термін придатності яких наближається', 'Use ingredients that expire soon'],
  personal: ['Рекомендуємо саме тобі', 'Recommended for you'],
  ready: ['Можна приготувати прямо зараз', 'Ready to cook now'],
  few: ['Потрібно докупити лише 1–2 продукти', 'Only one or two ingredients to buy'],
  dinner: ['Швидка вечеря', 'Quick dinner'],
  budget: ['Бюджетні страви', 'Budget-friendly meals'],
  similar: ['На основі твоїх улюблених рецептів', 'Inspired by your favorites'],
  nutrition: ['Відповідає твоїм цілям харчування', 'Matches your nutrition targets'],
  rediscover: ['Ти давно цього не готував', 'You haven’t cooked these in a while'],
  new: ['Спробуй щось нове', 'Try something new'],
} satisfies Record<RecommendationSection, readonly [string, string]>;
const EMPTY_RECOMMENDATIONS: readonly Recommendation[] = [];

export function HomeRecommendations({ restrictions, substitutions, onSelectRecipe }: {
  restrictions: RecipeRestrictions;
  substitutions: Readonly<Record<string, RecipeSubstitutionChoices>>;
  onSelectRecipe: (recipe: RecipeSummary, servings?: number) => void;
}) {
  const { language, t } = useSettings();
  const { app, recommendations, hideRecommendation, resetRecommendationLearning } = usePersonalization();
  const model = useRecommendations(restrictions);
  const [showAll, setShowAll] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const source = useMemo(() => ({ model, restrictions, substitutions }), [model, restrictions, substitutions]);
  const [result, setResult] = useState<{ source: typeof source; entries: Recommendation[] }>();
  useEffect(() => {
    if (!app.recommendations) return;
    const entries: Recommendation[] = [];
    let next = 0;
    let timer: number;
    function evaluateBatch() {
      const end = Math.min(next + 40, PLANNER_RECIPES.length);
      for (; next < end; next++) {
        const recipe = PLANNER_RECIPES[next];
        const entry = model.evaluate(applyRecipeSubstitutions(recipe, substitutions[recipe.id], restrictions));
        if (entry) entries.push(entry);
      }
      if (next < PLANNER_RECIPES.length) timer = window.setTimeout(evaluateBatch, 0);
      else setResult({ source, entries });
    }
    timer = window.setTimeout(evaluateBatch, 0);
    return () => window.clearTimeout(timer);
  }, [app.recommendations, source, model, restrictions, substitutions]);
  const entries = result?.source === source ? result.entries : EMPTY_RECOMMENDATIONS;
  const groups = useMemo(() => groupRecommendations(entries), [entries]);
  const title = (recipe: RecipeSummary) => language === 'uk' ? recipe.title : recipe.english.title;

  async function change(action: () => Promise<boolean>, success: string) {
    setPending(true);
    try {
      setMessage(await action() ? success : t('Зміни не збережено. Спробуй ще раз або скинь список прихованих страв.',
        'Changes could not be saved. Try again or reset the hidden recipes.'));
    } catch { setMessage(t('Зміни не збережено.', 'Changes could not be saved.')); }
    finally { setPending(false); }
  }

  if (!app.recommendations || !groups.length && !recommendations.hidden.length && !message) return null;
  return <section className="space-y-5" aria-label={t('Рекомендації рецептів', 'Recipe recommendations')}>
    {restrictions.selectedAllergens.length > 0 && groups.length > 0 && <p className="text-sm text-muted-foreground">
      {t('За алергії звіряй склад конкретних продуктів і можливі сліди алергенів на етикетці.', 'If you have an allergy, check product labels for ingredients and possible traces.')}
    </p>}
    <div id="suggested-recipes" className="space-y-5">
      {(showAll ? groups : groups.slice(0, 3)).map(({ id, recipes }) => <section key={id} aria-labelledby={`suggestion-${id}`}>
        <h3 id={`suggestion-${id}`} className="mb-2 font-serif text-xl font-semibold">{t(...headings[id])}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {recipes.map((entry) => {
            const recipe = entry.recipe;
            const expiry = entry.usesExpiring[0];
            const next = expiry && expiry.remaining > 0 ? entries.find((candidate) => candidate.recipe.id !== recipe.id &&
              candidate.usesExpiring.some(({ id: ingredient, used }) => ingredient === expiry.id && used.value <= expiry.remaining)) : undefined;
            return <article key={recipe.id} className="relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
              <button type="button" className="block w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                onClick={() => onSelectRecipe(recipe, entry.servings)}>
                <FoodImage src={recipe.imageSrc} alt="" className="aspect-[3/1] w-full object-cover" loading="lazy" />
                <span className="block px-3 pt-2.5 font-serif font-semibold hover:underline">{title(recipe)}</span>
              </button>
              <FavoriteRecipeButton recipeId={recipe.id} title={title(recipe)} className="absolute right-2 top-2 bg-card" />
              <div className="space-y-2 px-3 pb-1 pt-1 text-sm">
                <RecommendationReasons entry={entry} />
                <RecipeGoalContribution nutrition={recipe.nutrition} targets={entry.nutrition.targets}
                  partial={recipe.ingredientVariant?.nutrition === 'partial'} />
                {id === 'expiring' && next && <button type="button" className="min-h-10 text-left font-medium text-primary underline"
                  onClick={() => onSelectRecipe(next.recipe, next.servings)}>
                  {t('Страва для решти продукту', 'Use the remaining ingredient')} · {title(next.recipe)}
                </button>}
                <Button variant="ghost" size="sm" className="min-h-10 px-1" disabled={pending}
                  aria-label={t(`Не рекомендувати · ${title(recipe)}`, `Hide recommendation · ${title(recipe)}`)}
                  onClick={() => void change(() => hideRecommendation(recipe.id), t('Рекомендацію приховано.', 'Recommendation hidden.'))}>
                  <EyeOff aria-hidden="true" /> {t('Не рекомендувати', 'Hide recommendation')}
                </Button>
              </div>
            </article>;
          })}
        </div>
      </section>)}
    </div>
    <div className="flex flex-wrap gap-2">
      {groups.length > 3 && <Button type="button" variant="outline" aria-expanded={showAll} aria-controls="suggested-recipes"
        onClick={() => setShowAll(!showAll)}>{showAll ? t('Згорнути добірки', 'Show fewer collections') : t('Більше добірок', 'Show more collections')} <ArrowRight aria-hidden="true" /></Button>}
      {!confirmReset && <Button type="button" variant="ghost" className="h-auto min-h-9 max-w-full whitespace-normal text-left" disabled={pending} onClick={() => setConfirmReset(true)}>
        <RotateCcw aria-hidden="true" />{t('Скинути підбір', 'Reset recommendation learning')}
      </Button>}
    </div>
    {confirmReset && <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
      <p>{t('Приховані страви знову стануть доступними для підбору, а попередні приготування перестануть впливати на рекомендації.', 'Hidden dishes become eligible again and past cooking stops influencing recommendations.')}</p>
      <Button type="button" disabled={pending} size="sm" onClick={() => void change(() =>
        resetRecommendationLearning().then((saved) => { if (saved) setConfirmReset(false); return saved; }),
        t('Підбір скинуто.', 'Recommendation learning was reset.'))}>{t('Скинути', 'Reset')}</Button>
      <Button type="button" variant="ghost" disabled={pending} size="sm" onClick={() => setConfirmReset(false)}>{t('Скасувати', 'Cancel')}</Button>
    </div>}
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}

function RecommendationReasons({ entry }: { entry: Recommendation }) {
  const { language, t } = useSettings();
  const { matched, usesExpiring, servings, duration } = entry;
  const expiry = usesExpiring[0];
  const item = expiry && getIngredient(expiry.id);
  const messages: string[] = [];
  const { leftover } = entry;
  const { pantryDay } = useCart();
  if (leftover) {
    messages.push(t(`У вас уже є ${formatServings(leftover.servings, 'uk')} цієї страви`, `You already have ${formatServings(leftover.servings, 'en')} of this dish`));
    if (leftover.cookedOn === previousDay(pantryDay)) messages.push(t('Можна використати вчорашні залишки', 'You can use yesterday’s leftovers'));
    if (leftover.expiresOn) messages.push(t(`Ваша дата «вжити до» · ${leftover.expiresOn}`, `Your use-by date · ${leftover.expiresOn}`));
  }
  if (expiry && item) messages.push(t(
    `Скоро спливає термін · ${item.label} · ${formatIngredientAmount(expiry.used, language, 'measured')}`,
    `Expires soon · ${item.labelEn} · ${formatIngredientAmount(expiry.used, language, 'measured')}`,
  ));
  const covered = matched.requiredIngredients - matched.missingIngredients;
  if (!leftover && matched.missingIngredients === 1 && matched.unknownQuantities === 0 && covered > 0) {
    messages.push(t('Для цієї страви майже нічого не потрібно докуповувати', 'You need to buy almost nothing for this dish'));
  }
  if (covered > 0) messages.push(t(`У запасах достатньо для ${covered} з ${matched.requiredIngredients} інгредієнтів`,
    `Enough in the pantry for ${covered} of ${matched.requiredIngredients} ingredients`));
  if (entry.affordable && entry.checkout && entry.checkout.amount > 0) {
    const amount = entry.checkout.amount.toLocaleString(language, { style: 'currency', currency: 'UAH' });
    messages.push(entry.checkout.estimated ? t(`Оцінка покупок у межах бюджету · ≈ ${amount}`, `Estimated shop within budget · ≈ ${amount}`)
      : t(`Покупки в межах бюджету за перевіреними цінами · ${amount}`, `Groceries within budget at checked prices · ${amount}`));
  }
  if (entry.similar) messages.push(t('Спільні інгредієнти й тип страви з обраними рецептами', 'Shares ingredients and a dish type with favorites'));
  if (entry.explicitPreference) messages.push(t('Враховано твої вподобання', 'Matches your stated preferences'));
  if (entry.daysSince !== null && entry.daysSince >= 30) messages.push(t(`Востаннє готували ${Math.floor(entry.daysSince)} днів тому`, `Last cooked ${Math.floor(entry.daysSince)} days ago`));
  else if (entry.novelty) messages.push(t('Цієї страви ще немає в недавній історії приготування', 'This dish is new in your recent cooking history'));
  return <div className="space-y-0.5 text-muted-foreground">
    <p>{t(`${duration} хв з урахуванням очікування · Порцій: ${servings}`, `${duration} min including waiting · Servings: ${servings}`)}</p>
    {messages.map((message) => <p key={message}>{message}</p>)}
    {matched.unknownQuantities > 0 && <p>{t('Деякі залишки потребують уточнення.', 'Some pantry quantities need confirmation.')}</p>}
    {entry.incompleteAllergens && <p>{t('Для частини інгредієнтів дані про склад неповні.', 'Some ingredients have incomplete information.')}</p>}
  </div>;
}
