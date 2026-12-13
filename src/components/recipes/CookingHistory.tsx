import { useState } from 'react';
import { History, RotateCcw, Star } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { CookingRating } from '@/src/components/recipes/CookingRating';
import { useCriticalAction } from '@/src/components/account/criticalMessages';
import { formatServings } from '@/src/lib/recipePortions';
import type { CookedDish } from '@/src/lib/inventoryTransactions';
import type { RecipeSummary } from '@/src/types/navigation';

export function CookingHistory({ catalog, onOpenRecipe }: {
  catalog: ReadonlyMap<string, RecipeSummary>;
  onOpenRecipe: (id: string) => void;
}) {
  const { language, t } = useSettings();
  const { cookingHistory } = useCart();

  return (
    <section aria-label={t('Історія приготувань', 'Cooking history')} className="space-y-4">
      <h2 className="font-serif text-2xl font-semibold">{t('Історія приготувань', 'Cooking history')}</h2>
      {cookingHistory.length ? (
        <ul className="space-y-3">
          {cookingHistory.map((dish) => {
            const recipe = catalog.get(dish.recipeId);
            const title = recipe ? language === 'uk' ? recipe.title : recipe.english.title : t('Збережена страва', 'Saved dish');
            return <HistoryEntry key={dish.id} dish={dish} title={title} onOpenRecipe={recipe ? () => onOpenRecipe(dish.recipeId) : undefined} />;
          })}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-[#C2D1C5] bg-[#EDF4EE]/50 p-6 text-center dark:border-[#3A4B3E] dark:bg-[#202A22]/60">
          <History className="mx-auto mb-2 size-6 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
          <p className="text-sm">{t('Позначте рецепт приготованим, щоб додати перший запис.', 'Mark a recipe as cooked to add your first entry.')}</p>
        </div>
      )}
    </section>
  );
}

function HistoryEntry({ dish, title, onOpenRecipe }: { dish: CookedDish; title: string; onOpenRecipe?: () => void }) {
  const { language, t } = useSettings();
  const { undoCookingDeduction, saveCookingFeedback, pantryLots } = useCart();
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(dish.rating);
  const [note, setNote] = useState(dish.note);
  const [pending, setPending] = useState(false);
  const [undoError, setUndoError] = useState<[string, string] | null>(null);
  const critical = useCriticalAction('undo-cook');

  const legacyDeduction = Boolean(pantryLots && dish.deductions.some((deduction) => !deduction.lotId));

  async function undo() {
    setPending(true);
    setUndoError(null);
    critical.begin();
    try { setUndoError(await undoCookingDeduction(dish.id) ? null : critical.explain()); }
    finally { setPending(false); }
  }

  async function save() {
    setPending(true);
    try {
      await saveCookingFeedback(dish.id, rating, note);
      setEditing(false);
    } finally { setPending(false); }
  }

  return (
    <li className="space-y-3 rounded-2xl border border-[#E3EAE4] bg-[#FDFCFA] p-4 dark:border-[#2A372D] dark:bg-[#181F1A]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words font-serif text-lg font-semibold">
            {onOpenRecipe ? <button type="button" onClick={onOpenRecipe} className="cursor-pointer text-left hover:text-[#568362] dark:hover:text-[#82B38E]">{title}</button> : title}
          </h3>
          <p className="mt-1 text-sm text-[#5C695F] dark:text-[#A9B8AC]">
            <time dateTime={dish.cookedAt}>{new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(dish.cookedAt))}</time>
            {' · '}{formatServings(dish.servings, language)}
          </p>
        </div>
        {dish.rating && <p className="flex items-center gap-1 rounded-xl bg-[#F4EBD5] px-2 py-1 text-sm font-medium text-[#886321] dark:bg-[#3D3321] dark:text-[#E6C77B]">
          <Star className="size-4 fill-current" aria-hidden="true" />{dish.rating}/5
        </p>}
      </div>
      {dish.note && !editing && <p className="whitespace-pre-wrap break-words text-sm">{dish.note}</p>}
      {editing ? <div className="space-y-2">
        <CookingRating rating={rating} onChange={setRating} />
        <label className="block text-sm font-semibold">{t('Особиста нотатка до приготування', 'Personal cooking note')}
          <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)}
            className="mt-1 w-full rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] p-2 text-sm font-normal dark:border-[#3A4B3E] dark:bg-[#202A22]" />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setEditing(false)}>{t('Скасувати', 'Cancel')}</Button>
          <Button type="button" size="sm" disabled={pending} onClick={() => { void save(); }}>{t('Зберегти відгук', 'Save feedback')}</Button>
        </div>
      </div> : <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => { setRating(dish.rating); setNote(dish.note); setEditing(true); }}>
          {t('Оцінка й нотатка', 'Rating and note')}
        </Button>
        {!dish.reversed && dish.deductions.length > 0 && !legacyDeduction && <Button type="button" variant="outline" size="sm" disabled={pending}
          onClick={() => { void undo(); }}><RotateCcw className="size-4" aria-hidden="true" />{t('Скасувати списання', 'Undo deduction')}</Button>}
      </div>}
      {dish.reversed && <p role="status" className="text-sm text-[#487253] dark:text-[#9AC9A6]">{t('Списання скасовано. Продукти повернуто в запаси.', 'Deduction undone. Ingredients were returned to the pantry.')}</p>}
      {legacyDeduction && !dish.reversed && <p className="text-sm text-muted-foreground">
        {t('Це списання збережено до переходу на партії. За потреби відкоригуйте запас вручну.',
          'This deduction predates pantry lots. Adjust the stock manually if needed.')}
      </p>}
      {undoError && !dish.reversed && <p role="alert" className="text-sm">{t(...undoError)}</p>}
    </li>
  );
}
