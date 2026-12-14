import { cloneElement, useEffect, useId, useState, type ReactElement } from 'react';
import { ArrowRight, Plus, Search, Trash2 } from 'lucide-react';
import { useCookbook } from '@/src/context/CookbookContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { INGREDIENTS, type BaseIngredient } from '@/src/data/ingredients';
import { activeAppliances, KITCHEN_APPLIANCES, MEAL_OPTIONS } from '@/src/data/planner';
import { RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '@/src/data/recipeCatalogLabels';
import { localizeAppliance, localizeMeal } from '@/src/data/translations';
import { isRecipeUnit } from '@/src/lib/domainValidation';
import { foodTokens, searchStem } from '@/src/lib/food/normalize';
import { asRecord } from '@/src/lib/localStorage';
import {
  encodePersonalRecipe, isPersonalRecipeId, MAX_PERSONAL_RECIPE_SIZE, PERSONAL_INGREDIENT_LIMIT, PERSONAL_RECIPE_LIMIT,
  PERSONAL_STEP_LIMIT, readOwnRecipe, type OwnRecipe, type PersonalRecipe,
} from '@/src/lib/personalRecipes';
import { formatIngredientAmount } from '@/src/lib/recipePortions';
import type { RecipeIngredient, RecipeStep, RecipeUnit } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

type Unit = RecipeUnit | 'kg' | 'l';
const units: Unit[] = ['g', 'kg', 'ml', 'l', 'piece', 'tsp', 'tbsp', 'clove', 'pinch', 'slice', 'sprig', 'head', 'small_head', 'large_sheet'];
const field = 'mt-1 min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
type IngredientRow = Omit<RecipeIngredient, 'amount'> & { quantity: string; unit: Unit };
type Draft = Omit<OwnRecipe, 'ingredients' | 'steps' | 'servings' | 'prepMinutes' | 'cookMinutes'> & {
  ingredients: IngredientRow[];
  steps: (Omit<RecipeStep, 'minutes'> & { duration: string })[];
  servings: string;
  prepMinutes: string;
  cookMinutes: string;
  note: string;
};
type DraftSnapshot = { id: string; base: string | null; draft: Draft };
const ingredientRow = (): IngredientRow => ({ name: '', quantity: '', unit: 'g' });
const stepRow = (index: number): Draft['steps'][number] => ({ stepNumber: String(index + 1), instruction: '', duration: '' });
const empty: OwnRecipe = {
  title: '', description: '', meal: 'dinner', dishType: 'main', servings: 2, prepMinutes: null, cookMinutes: null,
  difficulty: 'easy', ingredients: [], steps: [], appliances: [], sourceId: null, useSourceImage: false,
};

function toDraft(recipe: OwnRecipe = empty, note = ''): Draft {
  return {
    ...recipe, note, servings: String(recipe.servings), prepMinutes: recipe.prepMinutes?.toString() ?? '',
    cookMinutes: recipe.cookMinutes?.toString() ?? '',
    ingredients: recipe.ingredients.length ? recipe.ingredients.map(({ amount, ...item }) =>
      ({ ...item, quantity: amount?.value.toString() ?? '', unit: amount?.unit ?? 'g' })) : [ingredientRow()],
    steps: recipe.steps.length ? recipe.steps.map(({ minutes, ...step }) => ({ ...step, duration: minutes?.toString() ?? '' })) : [stepRow(0)],
  };
}

function readDraft(raw: string | null, sourceId: string | null): DraftSnapshot | undefined {
  try {
    const { id, base, draft } = asRecord(JSON.parse(raw ?? 'null'));
    const data = asRecord(draft);
    if (!isPersonalRecipeId(id) || !id.startsWith('own-') || (base !== null && typeof base !== 'string') ||
        data.sourceId !== sourceId || typeof data.useSourceImage !== 'boolean' ||
        !['title', 'description', 'note', 'servings', 'prepMinutes', 'cookMinutes'].every((key) => typeof data[key] === 'string') ||
        !MEAL_OPTIONS.some((meal) => meal.id === data.meal) ||
        typeof data.difficulty !== 'string' || !Object.hasOwn(RECIPE_DIFFICULTIES, data.difficulty) ||
        typeof data.dishType !== 'string' || !Object.hasOwn(RECIPE_DISH_TYPES, data.dishType) ||
        !Array.isArray(data.appliances) || !Array.isArray(data.ingredients) || data.ingredients.length > PERSONAL_INGREDIENT_LIMIT ||
        !Array.isArray(data.steps) || data.steps.length > PERSONAL_STEP_LIMIT) return;
    if (data.ingredients.some((row) => {
      const { name, quantity, unit, note, ingredientId } = asRecord(row);
      return typeof name !== 'string' || typeof quantity !== 'string' || (unit !== 'kg' && unit !== 'l' && !isRecipeUnit(unit)) ||
        (note !== undefined && typeof note !== 'string') || (ingredientId !== undefined && typeof ingredientId !== 'string');
    }) || data.steps.some((row) => {
      const { stepNumber, instruction, duration, title } = asRecord(row);
      return typeof stepNumber !== 'string' || typeof instruction !== 'string' || typeof duration !== 'string' ||
        (title !== undefined && typeof title !== 'string');
    })) return;
    return { id, base, draft: draft as Draft };
  } catch { /* A malformed draft cannot initialize the editor. */ }
}

function recipeFromDraft(form: Draft) {
  const number = (text: string) => /^\d+(?:[.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : NaN;
  const optionalMinutes = (text: string) => text.trim() ? number(text) : null;
  return readOwnRecipe({
    ...form, servings: number(form.servings), prepMinutes: optionalMinutes(form.prepMinutes), cookMinutes: optionalMinutes(form.cookMinutes),
    ingredients: form.ingredients.map(({ quantity, unit, ...item }) => ({
      ...item, amount: !quantity.trim() ? null : {
        value: number(quantity) * (unit === 'kg' || unit === 'l' ? 1000 : 1),
        unit: unit === 'kg' ? 'g' : unit === 'l' ? 'ml' : unit,
      },
    })),
    steps: form.steps.map(({ duration, ...step }) => ({ ...step, ...(duration.trim() && { minutes: number(duration) }) })),
  });
}

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="min-w-0">
    <label htmlFor={id} className="block text-sm font-medium">{label}</label>
    {cloneElement(children, { id })}
  </div>;
}

const catalog = INGREDIENTS.map((item) => ({
  item, names: new Set([item.label, item.labelEn, ...(item.synonyms?.uk ?? []), ...(item.synonyms?.en ?? [])]
    .flatMap((name) => foodTokens(name).map(searchStem))),
}));

function IngredientPicker({ onChoose }: { onChoose: (item: BaseIngredient) => void }) {
  const { t } = useSettings();
  const [query, setQuery] = useState('');
  const terms = foodTokens(query).map(searchStem);
  const matches = catalog.filter(({ names }) => terms.every((term) => [...names].some((name) => name.startsWith(term)))).slice(0, 12);
  return <div className="rounded-xl bg-secondary p-3">
    <Field label={t('Пошук інгредієнта в каталозі', 'Search ingredient catalog')}>
      <input type="search" value={query} autoFocus onChange={(event) => setQuery(event.target.value)} className={field} />
    </Field>
    <div className="mt-2 flex flex-wrap gap-1">
      {matches.map(({ item }) => <Button key={item.id} type="button" variant="outline" size="sm" onClick={() => onChoose(item)}>
        {t(item.label, item.labelEn)}
      </Button>)}
    </div>
    {!matches.length && <p className="mt-2 text-sm text-muted-foreground">{t('Збігів немає. Можна ввести власну назву.', 'No matches. You can enter your own ingredient name.')}</p>}
  </div>;
}

export function PersonalRecipeEditor({ id: editId, initial, onClose, onSaved }: {
  id?: string; initial?: OwnRecipe; onClose: () => void; onSaved: (id: string) => void;
}) {
  const { language, t } = useSettings();
  const { cookbook, editCookbook, personal, updatePersonal } = useCookbook();
  const { storage, keyFor } = useUserDataScope();
  const key = keyFor('cookbook-draft:' + (editId ?? initial?.sourceId ?? 'new'));
  const original = editId ? personal.recipes[editId] : undefined;
  const [initialDraft] = useState(() => toDraft(initial, cookbook.notes[editId ?? '']));
  const [recovery] = useState(() => {
    const read = storage.read(key);
    return read.ok ? readDraft(read.value, initial?.sourceId ?? null) : undefined;
  });
  const [draftId] = useState(() => editId ?? recovery?.id ?? ('own-' + crypto.randomUUID()));
  const [base, setBase] = useState(() => recovery?.base ?? (original ? encodePersonalRecipe(original) : null));
  const [form, setForm] = useState(() => recovery?.draft ?? initialDraft);
  const [picker, setPicker] = useState<number>();
  const [closing, setClosing] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(form) !== JSON.stringify(initialDraft);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ''; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function persist(draft: Draft, baseline = base) {
    const saved = storage.write(key, JSON.stringify({ id: draftId, base: baseline, draft }));
    setStorageError(!saved);
    return saved;
  }

  function change(patch: Partial<Draft>) {
    const next = { ...form, ...patch };
    setForm(next);
    setError('');
    persist(next);
  }

  function changeIngredient(index: number, patch: Partial<IngredientRow>) {
    change({ ingredients: form.ingredients.map((item, i) => i === index ? { ...item, ...patch } : item) });
  }

  function requestClose() {
    if (saving) return;
    if (dirty) setClosing(true);
    else onClose();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const recipe = recipeFromDraft(form);
    if (!recipe) {
      setError(t('Перевірте назву, порції, час, кількість інгредієнтів і заповнення кроків.',
        'Check the title, servings, times, ingredient quantities, and instructions.'));
      return;
    }
    const record: PersonalRecipe = { kind: 'own', archived: false, recipe };
    const content = encodePersonalRecipe(record);
    if (content.length > MAX_PERSONAL_RECIPE_SIZE) {
      setError(t('Рецепт завеликий. Скоротіть опис або інструкції.', 'This recipe is too large. Shorten its description or instructions.'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      let savedId = draftId;
      let conflict = false;
      let full = false;
      const saved = await updatePersonal((current) => {
        const currentRecipe = current.recipes[draftId];
        if (currentRecipe && !currentRecipe.archived && encodePersonalRecipe(currentRecipe) === content) return current;
        if (currentRecipe?.archived || (currentRecipe ? encodePersonalRecipe(currentRecipe) : null) !== base) {
          conflict = true;
          return current;
        }
        if (!currentRecipe) {
          const duplicate = Object.entries(current.recipes).find(([, item]) => !item.archived && encodePersonalRecipe(item) === content);
          if (duplicate) { savedId = duplicate[0]; return current; }
          if (Object.values(current.recipes).filter(({ archived }) => !archived).length >= PERSONAL_RECIPE_LIMIT) {
            full = true;
            return current;
          }
        }
        return { ...current, recipes: { ...current.recipes, [draftId]: record } };
      });
      if (conflict || !saved.recipes[savedId] || encodePersonalRecipe(saved.recipes[savedId]) !== content) {
        setError(conflict ? t('Рецепт змінився. Збережіть чернетку і звірте її з актуальною версією.', 'This recipe changed. Keep your draft and compare it with the current version.')
          : full ? t('Кулінарна книга заповнена. Приберіть рецепт, щоб додати новий.', 'The cookbook is full. Remove a recipe to add another.')
          : t('Рецепт не збережено. Повторіть спробу.', 'The recipe could not be saved. Try again.'));
        return;
      }
      const note = form.note.trim();
      if ((cookbook.notes[savedId] ?? '') !== note) {
        const savedBook = await editCookbook({ type: 'note', recipeId: savedId, text: note });
        if ((savedBook.notes[savedId] ?? '') !== note) {
          setBase(content);
          persist(form, content);
          setError(t('Рецепт збережено. Не вдалося зберегти нотатку. Повторіть спробу.', 'The recipe was saved. Retry saving the note.'));
          return;
        }
      }
      storage.write(key, 'null');
      onSaved(savedId);
    } finally { setSaving(false); }
  }

  function moveStep(index: number, offset: -1 | 1) {
    const steps = [...form.steps];
    [steps[index], steps[index + offset]] = [steps[index + offset], steps[index]];
    change({ steps });
  }

  return <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-2xl">
      <form onSubmit={(event) => { void submit(event); }} className="flex min-h-0 flex-col">
        <header className="border-b border-border px-4 py-4 pr-16 sm:px-6 sm:pr-16">
          <DialogTitle>{editId ? t('Редагувати рецепт', 'Edit recipe') : initial ? t('Власна копія рецепта', 'Personal recipe copy') : t('Новий рецепт', 'New recipe')}</DialogTitle>
          <DialogDescription>{t('Назва, інгредієнти та хоча б один крок потрібні для збереження.',
            'A title, ingredients, and at least one step are required.')}</DialogDescription>
        </header>
        <div className="min-h-0 space-y-5 overflow-y-auto p-4 sm:p-6">
          {recovery && <p role="status" className="text-sm text-primary">{t('Відновлено чернетку з цього пристрою.', 'Draft restored from this device.')}</p>}
          <Field label={t('Назва рецепта', 'Recipe title')}>
            <input value={form.title} onChange={(event) => change({ title: event.target.value })} maxLength={120} required className={field} />
          </Field>
          <Field label={t('Короткий опис', 'Short description')}>
            <textarea value={form.description} onChange={(event) => change({ description: event.target.value })} maxLength={800} rows={2} className={field} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Прийом їжі', 'Meal')}>
              <select value={form.meal} onChange={(event) => change({ meal: event.target.value as OwnRecipe['meal'] })} className={field}>
                {MEAL_OPTIONS.map((meal) => <option key={meal.id} value={meal.id}>{localizeMeal(meal, language).label}</option>)}
              </select>
            </Field>
            <Field label={t('Тип страви', 'Dish type')}>
              <select value={form.dishType} onChange={(event) => change({ dishType: event.target.value as OwnRecipe['dishType'] })} className={field}>
                {Object.entries(RECIPE_DISH_TYPES).map(([id, labels]) => <option key={id} value={id}>{labels[language]}</option>)}
              </select>
            </Field>
            <Field label={t('Порції', 'Servings')}>
              <input inputMode="numeric" value={form.servings} onChange={(event) => change({ servings: event.target.value })} required className={field} />
            </Field>
            <Field label={t('Складність', 'Difficulty')}>
              <select value={form.difficulty} onChange={(event) => change({ difficulty: event.target.value as OwnRecipe['difficulty'] })} className={field}>
                {Object.entries(RECIPE_DIFFICULTIES).map(([id, labels]) => <option key={id} value={id}>{labels[language]}</option>)}
              </select>
            </Field>
            <Field label={t('Підготовка, хв', 'Prep, min')}>
              <input inputMode="numeric" value={form.prepMinutes} onChange={(event) => change({ prepMinutes: event.target.value })} className={field} />
            </Field>
            <Field label={t('Приготування, хв', 'Cooking, min')}>
              <input inputMode="numeric" value={form.cookMinutes} onChange={(event) => change({ cookMinutes: event.target.value })} className={field} />
            </Field>
          </div>
          <details className="rounded-xl border border-border px-3">
            <summary className="cursor-pointer py-3 text-sm font-semibold">{t('Кухонна техніка', 'Kitchen equipment')}</summary>
            {form.appliances.includes('grill') && <p className="pb-2 text-sm text-muted-foreground">
              {t('Рецепт потребує застарілого обладнання. Щоб адаптувати його, оновіть інструкції та виберіть доступну техніку.',
                'This recipe requires retired equipment. Update the instructions and choose available appliances to adapt it.')}
            </p>}
            <div className="flex flex-wrap gap-x-4 pb-3">
              {KITCHEN_APPLIANCES.map((item) => <label className="inline-flex min-h-10 items-center gap-2 text-sm" key={item.id}>
                <input type="checkbox" checked={form.appliances.includes(item.id)} onChange={(event) => change({ appliances: event.target.checked
                  ? [...activeAppliances(form.appliances), item.id] : activeAppliances(form.appliances).filter((id) => id !== item.id) })} />{localizeAppliance(item, language).name}
              </label>)}
            </div>
          </details>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-serif text-xl font-semibold">{t('Інгредієнти', 'Ingredients')}</legend>
            <p className="text-xs text-muted-foreground">{t('Для обліку запасів обирайте з каталогу. Власні продукти в списку покупок потребують перевірки.',
              'Choose from the catalog to match pantry stock. Custom ingredients are flagged for review in shopping.')}</p>
            {form.ingredients.map((item, index) => <div key={index} className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><Field label={t(`Інгредієнт ${index + 1}`, `Ingredient ${index + 1}`)}>
                  <input value={item.name} onChange={(event) => changeIngredient(index, { name: event.target.value, ingredientId: undefined })}
                    maxLength={160} required className={field} />
                </Field></div>
                <Button type="button" variant="ghost" size="icon" className="mt-5 shrink-0" disabled={form.ingredients.length <= 1}
                  aria-label={t(`Видалити інгредієнт ${index + 1}`, `Remove ingredient ${index + 1}`)}
                  onClick={() => { setPicker(undefined); change({ ingredients: form.ingredients.filter((_, i) => i !== index) }); }}>
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </div>
              <Button type="button" variant="outline" size="sm" aria-expanded={picker === index} onClick={() => setPicker(picker === index ? undefined : index)}>
                <Search size={15} aria-hidden="true" />{t('Вибрати з каталогу', 'Choose from catalog')}
              </Button>
              {item.ingredientId && <span className="ml-2 text-xs text-primary">{t('Із каталогу', 'From catalog')}</span>}
              {picker === index && <IngredientPicker key={index} onChoose={(picked) => {
                changeIngredient(index, { ingredientId: picked.id, name: t(picked.label, picked.labelEn) });
                setPicker(undefined);
              }} />}
              <div className="grid grid-cols-2 gap-2">
                <Field label={t(`Кількість ${index + 1}`, `Amount ${index + 1}`)}>
                  <input inputMode="decimal" placeholder={t('За смаком', 'To taste')} value={item.quantity}
                    onChange={(event) => changeIngredient(index, { quantity: event.target.value })} className={field} />
                </Field>
                <Field label={t(`Одиниця ${index + 1}`, `Unit ${index + 1}`)}>
                  <select value={item.unit} onChange={(event) => changeIngredient(index, { unit: event.target.value as Unit })} className={field}>
                    {units.map((unit) => <option key={unit} value={unit}>{unit === 'kg' ? t('кг', 'kg') : unit === 'l' ? t('л', 'L')
                      : formatIngredientAmount({ value: 1, unit }, language).replace(/^1\s*/, '')}</option>)}
                  </select>
                </Field>
              </div>
              <Field label={t('Примітка до інгредієнта', 'Ingredient note')}>
                <input value={item.note ?? ''} maxLength={240} onChange={(event) => changeIngredient(index, { note: event.target.value })} className={field} />
              </Field>
            </div>)}
            <Button type="button" variant="outline" size="sm" disabled={form.ingredients.length >= PERSONAL_INGREDIENT_LIMIT}
              onClick={() => change({ ingredients: [...form.ingredients, ingredientRow()] })}><Plus size={16} aria-hidden="true" />
              {t('Додати інгредієнт', 'Add ingredient')}</Button>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-serif text-xl font-semibold">{t('Кроки приготування', 'Cooking steps')}</legend>
            {form.steps.map((step, index) => <div key={index} className="space-y-2 rounded-xl border border-border p-3">
              <Field label={t(`Крок ${index + 1}`, `Step ${index + 1}`)}>
                <textarea value={step.instruction} onChange={(event) => change({ steps: form.steps.map((item, i) =>
                  i === index ? { ...item, instruction: event.target.value } : item) })} maxLength={1200} required rows={2} className={field} />
              </Field>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="w-32"><Field label={t('Таймер, хв', 'Timer, min')}>
                  <input inputMode="numeric" value={step.duration} onChange={(event) => change({ steps: form.steps.map((item, i) =>
                    i === index ? { ...item, duration: event.target.value } : item) })} className={field} />
                </Field></div>
                <div className="flex gap-1">
                  <Button type="button" variant="outline" size="icon" disabled={index === 0} aria-label={t(`Підняти крок ${index + 1}`, `Move step ${index + 1} up`)} onClick={() => moveStep(index, -1)}><ArrowRight className="-rotate-90" size={16} aria-hidden="true" /></Button>
                  <Button type="button" variant="outline" size="icon" disabled={index === form.steps.length - 1} aria-label={t(`Опустити крок ${index + 1}`, `Move step ${index + 1} down`)} onClick={() => moveStep(index, 1)}><ArrowRight className="rotate-90" size={16} aria-hidden="true" /></Button>
                  <Button type="button" variant="ghost" size="icon" disabled={form.steps.length <= 1} aria-label={t(`Видалити крок ${index + 1}`, `Remove step ${index + 1}`)}
                    onClick={() => change({ steps: form.steps.filter((_, i) => i !== index) })}><Trash2 size={16} aria-hidden="true" /></Button>
                </div>
              </div>
            </div>)}
            <Button type="button" variant="outline" size="sm" disabled={form.steps.length >= PERSONAL_STEP_LIMIT}
              onClick={() => change({ steps: [...form.steps, stepRow(form.steps.length)] })}><Plus size={16} aria-hidden="true" />{t('Додати крок', 'Add step')}</Button>
          </fieldset>
          <Field label={t('Особиста нотатка', 'Personal note')}>
            <textarea value={form.note} onChange={(event) => change({ note: event.target.value })} maxLength={12000} rows={3} className={field} />
          </Field>
          {form.sourceId && <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={form.useSourceImage} onChange={(event) => change({ useSourceImage: event.target.checked })} />
            {t('Залишити фото з каталогу', 'Keep the catalog photo')}
          </label>}
        </div>
        <footer className="space-y-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {storageError && <p role="alert" className="text-sm text-destructive">{t('Чернетку не вдалося зберегти в браузері.', 'The draft could not be saved in this browser.')}</p>}
          {closing ? <>
            <p className="text-sm">{t('Залишити незбережені зміни як чернетку?', 'Keep your unsaved changes as a draft?')}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => { if (persist(form)) onClose(); }}>{t('Залишити чернетку', 'Keep draft')}</Button>
              <Button type="button" variant="outline" onClick={() => { if (storage.write(key, 'null')) onClose(); else setStorageError(true); }}>{t('Відкинути зміни', 'Discard changes')}</Button>
              <Button type="button" variant="ghost" onClick={() => setClosing(false)}>{t('Редагувати далі', 'Keep editing')}</Button>
            </div>
          </> : <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={requestClose} disabled={saving}>{t('Скасувати', 'Cancel')}</Button>
            <Button type="submit" disabled={saving}>{saving ? t('Зберігаємо…', 'Saving…') : t('Зберегти рецепт', 'Save recipe')}</Button>
          </div>}
        </footer>
      </form>
    </DialogContent>
  </Dialog>;
}
