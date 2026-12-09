import { lazy, Suspense, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Pencil, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { useSettings } from '@/src/context/SettingsContext';
import { usePersonalization, useAccountName } from '@/src/context/PersonalizationContext';
import { useAuth } from '@/src/context/AuthContext';
import { BUDGET_MAX, BUDGET_MIN, COMMON_DISLIKES, DIET_STYLES, HOME_PANTRY_ITEMS, KITCHEN_APPLIANCES, MAJOR_ALLERGENS,
  MAX_DINERS_PER_GROUP, MEAL_OPTIONS } from '@/src/data/planner';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { localizeAllergen, localizeAppliance, localizeDiet, localizeDislike, localizeMeal, localizeStore } from '@/src/data/translations';
import { getRecipeOriginLabel, RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '@/src/data/recipeCatalogLabels';
import { MAX_SERVINGS } from '@/src/lib/domainValidation';
import { CUISINE_LIMIT, FOOD_FAVORITE_LIMIT, NUTRITION_GOALS, NUTRITION_GOAL_LABELS, RECOMMENDED_DISH_TYPES } from '@/src/lib/accountOptions';
import { MENU_TIME_LIMITS } from '@/src/lib/menuPreferences';

const fieldClass = 'min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring sm:text-sm';
type Option = { id: string; label: string };
const CuisinePicker = lazy(async () => {
  const { PLANNER_RECIPES } = await import('@/src/data/plannerRecipes');
  const cuisines = [...new Set(PLANNER_RECIPES.map(({ origin }) => origin))];

  function FavoriteCuisines({ values, onChange }: { values: string[]; onChange: (values: string[]) => void }) {
    const { language, t } = useSettings();
    const options = useMemo(() => cuisines.map((id) => ({ id, label: getRecipeOriginLabel(id, language) }))
      .sort((a, b) => a.label.localeCompare(b.label, language)), [language]);
    return <MultiPicker label={t('Улюблені кухні', 'Favorite cuisines')} options={options}
      values={values} onChange={onChange} limit={CUISINE_LIMIT} />;
  }

  return { default: FavoriteCuisines };
});

function useDraft<T extends object>(data: T, save: (patch: Partial<T>) => Promise<boolean>) {
  const [patch, setPatch] = useState<Partial<T>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<boolean>();
  const value = { ...data, ...patch };
  function set<K extends keyof T>(key: K, value: T[K]) {
    setSaved(undefined);
    setPatch((previous) => ({ ...previous, [key]: value }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const ok = await save(patch);
      setSaved(ok);
      if (ok) setPatch({});
    } catch { setSaved(false); }
    finally { setBusy(false); }
  }
  return { value, set, busy, saved, dirty: Object.keys(patch).length > 0, submit };
}

function SaveForm({ form, children, invalid = false }: {
  form: { submit: (event: FormEvent<HTMLFormElement>) => Promise<void>; busy: boolean; dirty: boolean; saved?: boolean };
  children: ReactNode;
  invalid?: boolean;
}) {
  const { t } = useSettings();
  return <form onSubmit={(event) => void form.submit(event)} className="space-y-4">
    <fieldset disabled={form.busy} className="min-w-0 space-y-4">
      {children}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="submit" disabled={!form.dirty || invalid}>{t('Зберегти зміни', 'Save changes')}</Button>
        {form.saved !== undefined && <p className="text-sm text-muted-foreground" role="status">
          {form.saved ? t('Зміни збережено на цьому пристрої.', 'Changes saved on this device.')
            : t('Не вдалося зберегти зміни.', 'Could not save your changes.')}
        </p>}
      </div>
    </fieldset>
  </form>;
}

function SelectField({ label, value, options, onChange }: {
  label: string; value: string; options: readonly Option[]; onChange: (value: string) => void;
}) {
  const id = useId();
  return <div className="space-y-1.5 text-sm font-medium">
    <label htmlFor={id} className="block">{label}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass}>
      {options.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
    </select>
  </div>;
}

function OptionalNumber({ label, value, min, max, onChange }: {
  label: string; value: number | null; min: number; max: number; onChange: (value: number | null) => void;
}) {
  return <label className="block space-y-1.5 text-sm font-medium">{label}
    <input className={fieldClass} type="number" value={value ?? ''} step="1" min={min} max={max}
      onChange={(event) => onChange(event.target.value === '' ? null : event.target.valueAsNumber)} />
  </label>;
}

function MultiPicker<Id extends string>({ label, options, values, onChange, limit }: {
  label: string;
  options: readonly { id: Id; label: string }[];
  values: readonly Id[];
  onChange: (values: Id[]) => void;
  limit: number;
}) {
  const { t } = useSettings();
  const controlId = useId();
  return <div className="space-y-2">
    <div className="space-y-1.5">
      <label htmlFor={controlId} className="block text-sm font-medium">{label}</label>
      <select id={controlId} value="" disabled={values.length >= limit} className={fieldClass} onChange={(event) => {
        const option = options.find(({ id }) => id === event.target.value);
        if (option && !values.includes(option.id) && values.length < limit) onChange([...values, option.id]);
      }}>
        <option value="">{t('Додати зі списку', 'Add from the list')}</option>
        {options.filter(({ id }) => !values.includes(id)).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
    {values.length > 0 && <ul className="flex flex-wrap gap-1.5">
      {values.map((id) => {
        const optionLabel = options.find((option) => option.id === id)?.label ?? id;
        return <li key={id}>
          <button type="button" onClick={() => onChange(values.filter((value) => value !== id))}
            aria-label={t(`Видалити ${optionLabel}`, `Remove ${optionLabel}`)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-secondary px-3 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary">
            {optionLabel}<X className="size-3.5" aria-hidden="true" />
          </button>
        </li>;
      })}
    </ul>}
  </div>;
}

function useProviderPhoto(): string | undefined {
  const { user } = useAuth();
  const photo = user?.providerData.find(({ providerId }) => providerId === 'google.com')?.photoURL;
  if (!photo) return undefined;
  try {
    const url = new URL(photo);
    return url.protocol === 'https:' && url.hostname.endsWith('.googleusercontent.com') ? url.href : undefined;
  } catch { return undefined; }
}

export function AccountAvatar({ name, size = 'size-12' }: { name: string; size?: string }) {
  const { app } = usePersonalization();
  const provider = useProviderPhoto();
  const [broken, setBroken] = useState<string>();
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase();
  const photo = app.avatar === 'provider' ? provider : undefined;
  return <span className={`inline-flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-semibold text-primary`} aria-hidden="true">
    {photo && photo !== broken ? <img src={photo} className="h-full w-full object-cover" alt=""
      referrerPolicy="no-referrer" onError={() => setBroken(photo)} /> : initials || '•'}
  </span>;
}

export function PersonalDetails() {
  const { language, t } = useSettings();
  const { user, status } = useAuth();
  const { patchProfile, app, patchApp } = usePersonalization();
  const displayName = useAccountName();
  const [editing, setEditing] = useState(false);
  const form = useDraft({ displayName }, async ({ displayName: name }) =>
    !!name?.trim() && patchProfile({ displayName: name.trim() }));
  const avatar = useDraft({ avatar: app.avatar }, (change) => patchApp(change));
  const photo = useProviderPhoto();
  const registered = user?.metadata.creationTime ? new Date(user.metadata.creationTime) : null;
  const providerLabels = user?.providerData.flatMap(({ providerId }) => providerId === 'google.com' ? ['Google']
    : providerId === 'password' ? [t('Пошта та пароль', 'Email and password')] : []) ?? [];
  return <div className="space-y-5">
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
      <AccountAvatar name={displayName} size="size-14 text-lg sm:size-16" />
      <div className="min-w-0 space-y-1">
        {!editing && <p className="text-lg font-semibold [overflow-wrap:anywhere]">{displayName || t('Користувач Смакоти', 'Smakota member')}</p>}
        {user?.email && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{user.email}</p>}
        {user?.email && (status === 'unverified' ? <a href="#security" className="inline-flex min-h-11 max-w-full items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-4">
          {t('Пошта потребує підтвердження', 'Email needs verification')}
        </a> : <p className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-primary">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />{t('Електронну пошту підтверджено', 'Email verified')}
        </p>)}
      </div>
    </div>
    {(providerLabels.length > 0 || registered && Number.isFinite(registered.getTime())) && <dl className="grid gap-3 border-y border-border py-4 text-sm sm:grid-cols-2">
      {providerLabels.length > 0 && <div><dt className="text-muted-foreground">{t('Спосіб входу', 'Sign-in method')}</dt>
        <dd className="mt-1">{providerLabels.join(' · ')}</dd></div>}
      {registered && Number.isFinite(registered.getTime()) && <div><dt className="text-muted-foreground">{t('Створено', 'Created')}</dt>
        <dd className="mt-1"><time dateTime={registered.toISOString()}>{registered.toLocaleDateString(language, { dateStyle: 'long' })}</time></dd></div>}
    </dl>}
    <details open={editing} onToggle={(event) => setEditing(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <Pencil className="size-4 shrink-0" aria-hidden="true" />
        {t('Редагувати профіль', 'Edit profile')}
        <ChevronDown className={`ml-auto size-4 shrink-0 ${editing ? 'rotate-180' : ''}`} aria-hidden="true" />
      </summary>
      <div className="space-y-5 pt-2">
        <SaveForm form={form} invalid={!form.value.displayName.trim()}>
          <label className="block space-y-1.5 text-sm font-medium">{t('Ім’я користувача', 'Display name')}
            <input className={fieldClass} autoComplete="name" maxLength={120} required value={form.value.displayName}
              onChange={(event) => form.set('displayName', event.target.value)} />
          </label>
        </SaveForm>
        {photo && <SaveForm form={avatar}>
          <SelectField label={t('Аватар', 'Avatar')} value={avatar.value.avatar}
            options={[{ id: 'provider', label: t('Фото Google', 'Google photo') }, { id: 'initials', label: t('Ініціали', 'Initials') }]}
            onChange={(value) => avatar.set('avatar', value === 'initials' ? 'initials' : 'provider')} />
        </SaveForm>}
      </div>
    </details>
  </div>;
}

export function FoodPreferences() {
  const { food, patchFood } = usePersonalization();
  const { language, t } = useSettings();
  const form = useDraft(food, patchFood);
  const favorites = useMemo(() => HOME_PANTRY_ITEMS.map(({ id, label, labelEn }) => ({ id, label: language === 'uk' ? label : labelEn }))
    .sort((a, b) => a.label.localeCompare(b.label, language)), [language]);
  const inherit = { id: '', label: t('Без особистого налаштування', 'Use planner defaults') };
  return <SaveForm form={form}>
    <div className="grid gap-4 sm:grid-cols-2">
      <MultiPicker label={t('Улюблені продукти', 'Favorite ingredients')} options={favorites}
        values={form.value.favorites} onChange={(value) => form.set('favorites', value)} limit={FOOD_FAVORITE_LIMIT} />
      <MultiPicker label={t('Інгредієнти, яких уникаєте', 'Ingredients to avoid')} options={favorites}
        values={form.value.avoidedIngredients} onChange={(value) => form.set('avoidedIngredients', value)} limit={FOOD_FAVORITE_LIMIT} />
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">{t('Завантажуємо список кухонь…', 'Loading cuisines…')}</p>}>
        <CuisinePicker values={form.value.cuisines} onChange={(value) => form.set('cuisines', value)} />
      </Suspense>
      <MultiPicker label={t('Небажані продукти', 'Disliked foods')} options={COMMON_DISLIKES.map((option) => localizeDislike(option, language))} values={form.value.disliked}
        onChange={(value) => form.set('disliked', value)} limit={COMMON_DISLIKES.length} />
      <div className="space-y-1">
        <MultiPicker label={t('Алергії', 'Allergies')} options={MAJOR_ALLERGENS.map((option) => localizeAllergen(option, language))} values={form.value.allergens}
          onChange={(value) => form.set('allergens', value)} limit={MAJOR_ALLERGENS.length} />
        <p className="text-sm text-muted-foreground">{t('Рецепти з цими алергенами виключаються з підбору.', 'Recipes with these allergens are excluded from suggestions.')}</p>
      </div>
      <SelectField label={t('Тип харчування', 'Diet')} value={form.value.diet ?? ''} options={[inherit,
        ...DIET_STYLES.map((option) => localizeDiet(option, language))]}
        onChange={(value) => form.set('diet', DIET_STYLES.find(({ id }) => id === value)?.id ?? null)} />
      <SelectField label={t('Максимальна складність', 'Maximum difficulty')} value={form.value.maxDifficulty ?? ''}
        options={[inherit, ...Object.entries(RECIPE_DIFFICULTIES).map(([id, labels]) => ({ id, label: labels[language] }))]}
        onChange={(value) => form.set('maxDifficulty', value === 'easy' || value === 'medium' || value === 'hard' ? value : null)} />
      <SelectField label={t('Максимальний час', 'Maximum time')} value={form.value.maxMinutes?.toString() ?? ''}
        options={[inherit, ...MENU_TIME_LIMITS.map((minutes) => ({ id: String(minutes),
          label: minutes ? t(`${minutes} хв`, `${minutes} min`) : t('Без обмежень', 'No limit') }))]}
        onChange={(value) => form.set('maxMinutes', MENU_TIME_LIMITS.find((limit) => String(limit) === value) ?? null)} />
      <div className="space-y-1">
        <MultiPicker label={t('Доступна кухонна техніка', 'Available kitchen appliances')}
          options={KITCHEN_APPLIANCES.map((option) => ({ id: option.id, label: localizeAppliance(option, language).name }))}
          values={form.value.appliances ?? []} onChange={(value) => form.set('appliances', value)} limit={KITCHEN_APPLIANCES.length} />
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={form.value.appliances === null}
            onChange={(event) => form.set('appliances', event.target.checked ? null : [])} />
          {t('Брати техніку з планувальника', 'Inherit planner appliances')}
        </label>
      </div>
    </div>
  </SaveForm>;
}

export function NutritionPreferences() {
  const { language, t } = useSettings();
  const { goals, patchGoals } = usePersonalization();
  const form = useDraft(goals, patchGoals);
  return <SaveForm form={form}>
    <SelectField label={t('Персональна ціль', 'Nutrition goal')} value={form.value.goal ?? ''}
      options={[{ id: '', label: t('Без цілі', 'No goal') }, ...NUTRITION_GOALS.map((id) => ({ id, label: NUTRITION_GOAL_LABELS[id][language] }))]}
      onChange={(value) => form.set('goal', NUTRITION_GOALS.find((goal) => goal === value) ?? null)} />
    <p className="text-sm text-muted-foreground">{t('Добові значення задаються вручну для однієї людини. Вони слугують орієнтиром для порівняння меню.',
      'Set daily targets manually for one person. They are a reference for comparing your menu.')}</p>
    <div className="grid grid-cols-2 gap-3">
      <OptionalNumber label={t('Калорії, ккал', 'Calories, kcal')} value={form.value.kcal} min={1} max={20000} onChange={(v) => form.set('kcal', v)} />
      <OptionalNumber label={t('Білки, г', 'Protein, g')} value={form.value.proteinG} min={1} max={2000} onChange={(v) => form.set('proteinG', v)} />
      <OptionalNumber label={t('Жири, г', 'Fat, g')} value={form.value.fatG} min={1} max={2000} onChange={(v) => form.set('fatG', v)} />
      <OptionalNumber label={t('Вуглеводи, г', 'Carbohydrates, g')} value={form.value.carbsG} min={1} max={2000} onChange={(v) => form.set('carbsG', v)} />
    </div>
  </SaveForm>;
}

export function HouseholdPreferences() {
  const { language, t } = useSettings();
  const { household, patchHousehold } = usePersonalization();
  const form = useDraft(household, patchHousehold);
  const { adults, children, servings, mealsPerDay, meals, cookDays, useLeftovers } = form.value;
  const invalid = adults === 0 && children === 0;
  return <SaveForm form={form} invalid={invalid}>
    <p className="text-sm text-muted-foreground">{t('Ці параметри застосовуються до нового меню. Порожні поля беруть значення з планувальника.',
      'New menus use these defaults. Blank fields inherit the planner settings.')}</p>
    <div className="grid grid-cols-2 gap-3">
      <OptionalNumber label={t('Дорослі', 'Adults')} value={adults} min={0} max={MAX_DINERS_PER_GROUP} onChange={(v) => form.set('adults', v)} />
      <OptionalNumber label={t('Діти', 'Children')} value={children} min={0} max={MAX_DINERS_PER_GROUP} onChange={(v) => form.set('children', v)} />
      <OptionalNumber label={t('Стандартні порції', 'Default servings')} value={servings} min={1} max={MAX_SERVINGS} onChange={(v) => form.set('servings', v)} />
      <OptionalNumber label={t('Прийомів їжі на день', 'Meals per day')} value={mealsPerDay} min={1} max={MEAL_OPTIONS.length} onChange={(v) => form.set('mealsPerDay', v)} />
      <OptionalNumber label={t('Днів приготування на тиждень', 'Cooking days per week')} value={cookDays} min={1} max={7} onChange={(v) => form.set('cookDays', v)} />
    </div>
    {invalid && <p role="alert" className="text-sm text-destructive">{t('Додайте принаймні одного члена домогосподарства.', 'Add at least one household member.')}</p>}
    <MultiPicker label={t('Бажані прийоми їжі', 'Preferred meals')} options={MEAL_OPTIONS.map((option) => localizeMeal(option, language))} values={meals} onChange={(v) => form.set('meals', v)} limit={MEAL_OPTIONS.length} />
    <SelectField label={t('Приготування на декілька днів', 'Batch cooking')} value={useLeftovers === null ? '' : String(useLeftovers)}
      options={[{ id: '', label: t('Як у планувальнику', 'Use planner defaults') }, { id: 'true', label: t('Планувати готові порції', 'Plan leftovers') },
        { id: 'false', label: t('Готувати окремо', 'Cook separately') }]}
      onChange={(v) => form.set('useLeftovers', v === '' ? null : v === 'true')} />
  </SaveForm>;
}

export function BudgetPreferences() {
  const { t, language } = useSettings();
  const { shopping, patchShopping } = usePersonalization();
  const form = useDraft(shopping, patchShopping);
  const options = SUPERMARKETS.map((store) => ({ id: store.id, label: localizeStore(store, language).name }));
  return <SaveForm form={form}>
    <OptionalNumber label={t('Тижневий бюджет на продукти, ₴', 'Weekly grocery budget, UAH')}
      value={form.value.budget} min={BUDGET_MIN} max={BUDGET_MAX} onChange={(v) => form.set('budget', v)} />
    <SelectField label={t('Улюблений супермаркет', 'Favorite supermarket')} value={form.value.store ?? ''}
      options={[{ id: '', label: t('Не вибрано', 'No favorite') }, ...options]}
      onChange={(v) => form.set('store', options.find(({ id }) => id === v)?.id ?? null)} />
    <MultiPicker label={t('Пріоритетні супермаркети', 'Priority supermarkets')} options={options}
      values={form.value.priorities} onChange={(v) => form.set('priorities', v)} limit={options.length} />
    <SelectField label={t('Пріоритет автопідбору', 'Menu planning priority')} value={form.value.mode ?? ''}
      options={[{ id: '', label: t('Як у планувальнику', 'Use planner defaults') },
        { id: 'economy', label: t('Економія', 'Save money') }, { id: 'balanced', label: t('Баланс', 'Balanced') },
        { id: 'variety', label: t('Різноманітність', 'Variety') }]}
      onChange={(v) => form.set('mode', v === 'economy' || v === 'balanced' || v === 'variety' ? v : null)} />
  </SaveForm>;
}

export function AppPreferences() {
  const { language, setLanguage, themeMode, setTheme, t } = useSettings();
  const { app, patchApp, recommendations, patchRecommendations, resetRecommendationLearning } = usePersonalization();
  const form = useDraft(recommendations, patchRecommendations);
  const [reset, setReset] = useState(false);
  const [status, setStatus] = useState<boolean>();
  function show(promise: Promise<boolean>) { void promise.then(setStatus, () => setStatus(false)); }
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <SelectField label={t('Мова застосунку', 'App language')} value={language}
        options={[{ id: 'uk', label: 'Українська' }, { id: 'en', label: 'English' }]}
        onChange={(value) => setLanguage(value === 'en' ? 'en' : 'uk')} />
      <SelectField label={t('Тема', 'Theme')} value={themeMode}
        options={[{ id: 'light', label: t('Світла', 'Light') }, { id: 'dark', label: t('Темна', 'Dark') },
          { id: 'system', label: t('Системна', 'System') }]}
        onChange={(value) => show(setTheme(value === 'dark' || value === 'system' ? value : 'light'))} />
    </div>
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" checked={app.recommendations} onChange={(event) => show(patchApp({ recommendations: event.target.checked }))} />
      {t('Персональні рекомендації на головній', 'Personal recommendations on the home page')}
    </label>
    <details className="rounded-xl border border-border p-3">
      <summary className="cursor-pointer font-semibold">{t('Налаштування підбору рецептів', 'Recipe recommendation preferences')}</summary>
      <div className="mt-3 space-y-3">
        <SaveForm form={form}>
          <MultiPicker label={t('Улюблені категорії страв', 'Favorite dish categories')}
            options={RECOMMENDED_DISH_TYPES.map((id) => ({ id, label: RECIPE_DISH_TYPES[id][language] }))}
            values={form.value.dishTypes} onChange={(value) => form.set('dishTypes', RECOMMENDED_DISH_TYPES.filter((id) => value.includes(id)))}
            limit={RECOMMENDED_DISH_TYPES.length} />
          <OptionalNumber label={t('Бюджет покупок на страву, ₴', 'Grocery budget per dish, UAH')}
            value={form.value.dishBudget} min={1} max={BUDGET_MAX} onChange={(value) => form.set('dishBudget', value)} />
        </SaveForm>
        {reset ? <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{t('Приховані страви знову стануть доступними для підбору, попередня історія перестане впливати на порядок.',
            'Hidden dishes become eligible again and past cooking stops affecting the order.')}</p>
          <Button type="button" variant="outline" onClick={() => show(resetRecommendationLearning().then((saved) => {
            if (saved) setReset(false);
            return saved;
          }))}>{t('Підтвердити скидання', 'Confirm reset')}</Button>
        </div> : <Button type="button" variant="outline" onClick={() => setReset(true)}>
          {t('Скинути підбір', 'Reset recommendation learning')}
        </Button>}
      </div>
    </details>
    {status !== undefined && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      {status && <Check className="size-4" aria-hidden="true" />}
      {status ? t('Налаштування збережено.', 'Preference saved.') : t('Не вдалося зберегти налаштування.', 'Could not save the preference.')}
    </p>}
  </div>;
}
