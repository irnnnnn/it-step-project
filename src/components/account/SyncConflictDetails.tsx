import { useEffect, useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { HOME_PANTRY_ITEMS, MEAL_OPTIONS, WEEK_DAYS } from '@/src/data/planner';
import { localizeMeal, localizeWeekDay } from '@/src/data/translations';
import { useSettings } from '@/src/context/SettingsContext';
import { decodePersonalRecipe } from '@/src/lib/personalRecipes';
import type { SyncRecord, SyncRecordConflict } from '@/src/lib/firebase/syncRecords';

type Labels = readonly [string, string];
const types: Partial<Record<SyncRecord['collection'], Labels>> = {
  profiles: ['Профіль', 'Profile'],
  settings: ['Мова й оформлення', 'Language and appearance'],
  foodPreferences: ['Харчові вподобання', 'Food preferences'],
  nutritionGoals: ['Цілі харчування', 'Nutrition goals'],
  householdDefaults: ['Домогосподарство', 'Household'],
  shoppingPreferences: ['Бюджет і магазини', 'Budget and stores'],
  appPreferences: ['Налаштування застосунку', 'App settings'],
  recommendationPreferences: ['Підбір рецептів', 'Recipe recommendations'],
  plannerPreferences: ['Параметри планувальника', 'Planner settings'],
  pantry: ['Домашні запаси', 'Pantry'],
  pantryDetails: ['Дані про запас', 'Pantry details'],
  pantryLots: ['Партія продукту', 'Pantry lot'],
  cookingLotDeductions: ['Списання з партії', 'Lot deduction'],
  menuEntries: ['Страва в меню', 'Scheduled dish'],
  menuWeeks: ['Тижневе меню', 'Weekly menu'],
  cookingHistory: ['Історія приготування', 'Cooking history'],
  cookingProgress: ['Прогрес приготування', 'Cooking progress'],
  cookingDeductions: ['Списання продуктів', 'Ingredient deductions'],
  preparedDishes: ['Готова страва', 'Prepared dish'],
  preparedDishUses: ['Використання готової страви', 'Prepared dish use'],
  shoppingItems: ['Позиція списку покупок', 'Shopping list item'],
  shoppingLists: ['Список покупок', 'Shopping list'],
  shoppingPurchases: ['Фактична ціна покупки', 'Actual purchase price'],
  shoppingTrips: ['Завершена покупка', 'Completed shopping trip'],
  shoppingTripItems: ['Позиція завершеної покупки', 'Completed trip item'],
  favorites: ['Обране', 'Favorites'],
  collections: ['Кулінарна добірка', 'Cookbook collection'],
  collectionRecipes: ['Рецепт у добірці', 'Recipe in a collection'],
  recipeNotes: ['Примітка до рецепта', 'Recipe note'],
  personalRecipes: ['Особистий рецепт', 'Personal recipe'],
  recipeProfiles: ['Теги й оцінка рецепта', 'Recipe tags and rating'],
  savedRecipes: ['Збережений рецепт', 'Saved recipe'],
  recipeExclusions: ['Виключення з меню', 'Menu exclusion'],
  substitutions: ['Заміна інгредієнта', 'Ingredient substitution'],
};
const fields: Record<string, Labels> = {
  content: ['Вміст рецепта', 'Recipe contents'], archived: ['Видалений зі списку', 'Removed from cookbook'],
  displayName: ['Ім’я', 'Name'], language: ['Мова', 'Language'], theme: ['Тема', 'Theme'],
  systemTheme: ['Системна тема', 'System theme'], recommendations: ['Рекомендації', 'Recommendations'],
  avatar: ['Аватар', 'Avatar'], shoppingView: ['Режим покупок', 'Shopping view'],
  quantity: ['Кількість', 'Quantity'], unit: ['Одиниця', 'Unit'], amount: ['Потрібна кількість', 'Needed quantity'],
  expiresOn: ['Термін придатності', 'Expiry date'], openedOn: ['Дата відкриття', 'Date opened'], acquiredOn: ['Дата придбання', 'Date acquired'], depleted: ['Вичерпано', 'Depleted'],
  name: ['Назва', 'Name'], day: ['День', 'Day'], meal: ['Прийом їжі', 'Meal'], recipeId: ['Рецепт', 'Recipe'],
  servings: ['Порції', 'Servings'], pinned: ['Закріплено', 'Pinned'], leftoverOf: ['Партія готової страви', 'Cooked batch'],
  adults: ['Дорослі', 'Adults'], children: ['Діти', 'Children'], mealsPerDay: ['Прийомів їжі на день', 'Meals per day'],
  meals: ['Прийоми їжі', 'Meals'], days: ['Дні', 'Days'], cookDays: ['Дні приготування', 'Cooking days'],
  useLeftovers: ['Планувати залишки', 'Plan leftovers'], weeklyBudget: ['Тижневий бюджет', 'Weekly budget'],
  budget: ['Бюджет', 'Budget'], store: ['Магазин', 'Store'], priorities: ['Пріоритетні магазини', 'Priority stores'],
  mode: ['Режим', 'Mode'], goal: ['Ціль', 'Goal'], kcal: ['Калорії', 'Calories'], proteinG: ['Білки', 'Protein'],
  fatG: ['Жири', 'Fat'], carbsG: ['Вуглеводи', 'Carbohydrates'], favorites: ['Улюблене', 'Favorites'],
  avoidedIngredients: ['Виключені інгредієнти', 'Excluded ingredients'], cuisines: ['Кухні', 'Cuisines'],
  disliked: ['Небажані продукти', 'Disliked foods'], allergens: ['Алергії', 'Allergies'], diet: ['Тип харчування', 'Diet'],
  appliances: ['Техніка', 'Appliances'], maxMinutes: ['Час приготування', 'Cooking time'],
  maxDifficulty: ['Складність', 'Difficulty'], text: ['Текст', 'Text'], note: ['Примітка', 'Note'],
  rating: ['Оцінка', 'Rating'], checked: ['Придбано', 'Purchased'], fulfilled: ['Перенесено до запасів', 'Added to pantry'],
  priceKopecks: ['Введена ціна', 'Entered price'], totalKopecks: ['Фактична сума', 'Actual total'], basis: ['Основа розрахунку', 'Calculation basis'],
  transferred: ['Перенесено до запасів', 'Added to pantry'], purchasedOn: ['Дата покупки', 'Purchase date'], packages: ['Упаковки', 'Packs'],
};
const values: Record<string, Labels> = {
  uk: ['Українська', 'Ukrainian'], en: ['Англійська', 'English'], light: ['Світла', 'Light'], dark: ['Темна', 'Dark'],
  provider: ['Фото Google', 'Google photo'], initials: ['Ініціали', 'Initials'], overview: ['Огляд', 'Overview'],
  store: ['У магазині', 'In store'], economy: ['Економія', 'Economy'], balanced: ['Збалансовано', 'Balanced'],
  variety: ['Різноманітність', 'Variety'], easy: ['Легка', 'Easy'], medium: ['Середня', 'Medium'], hard: ['Складна', 'Advanced'],
};
const pantry = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));

export function SyncConflictDetails({ records, stagedAt, critical, locked, onChoice }: {
  records: SyncRecordConflict[];
  stagedAt?: string;
  critical: boolean;
  locked: boolean;
  onChoice: (key: string, choice: 'local' | 'cloud') => void;
}) {
  const { language, t } = useSettings();
  const [titles, setTitles] = useState<ReadonlyMap<string, Labels>>();
  const needRecipeNames = records.some(({ before, after, cloud }) => [before, after, cloud].some((record) =>
    record && ('recipeId' in record.data || record.collection === 'cookingProgress')));
  useEffect(() => {
    if (!needRecipeNames) return;
    let active = true;
    void import('@/src/data/plannerRecipes').then(({ PLANNER_RECIPES }) => {
      if (active) setTitles(new Map(PLANNER_RECIPES.map((item) => [item.id, [item.title, item.english.title]])));
    }).catch(() => {});
    return () => { active = false; };
  }, [needRecipeNames]);

  const nameOf = (id: string) => {
    const item = pantry.get(id);
    const recipe = titles?.get(id);
    return item ? t(item.label, item.labelEn) : recipe ? t(...recipe) : id;
  };
  function title(record: SyncRecord) {
    const { data } = record;
    if (record.collection === 'personalRecipes') return decodePersonalRecipe(record.data.content, record.data.archived)?.recipe.title ?? null;
    if ('recipeId' in data && data.recipeId) return nameOf(data.recipeId);
    if ('displayName' in data) return data.displayName;
    if ('name' in data && data.name) return data.name;
    if ('pantryId' in data && data.pantryId) return nameOf(data.pantryId);
    if ('ingredientId' in data && data.ingredientId) return nameOf(data.ingredientId);
    if (record.collection === 'pantry') return nameOf(record.id);
    if ('week' in data && data.week) return data.week;
    return null;
  }
  function formatValue(field: string, value: unknown): string {
    if (value === null || value === undefined || value === '') return t('Не вказано', 'Not set');
    if (typeof value === 'boolean') return value ? t('Так', 'Yes') : t('Ні', 'No');
    if (typeof value === 'number') return value.toLocaleString(language);
    if (Array.isArray(value)) return value.map((item) => formatValue(field, item)).join(', ') || t('Порожньо', 'Empty');
    if (typeof value !== 'string') return JSON.stringify(value);
    if (field === 'day' || field === 'days') {
      const day = WEEK_DAYS.find(({ id }) => id === value);
      if (day) return localizeWeekDay(day, language).fullLabel;
    }
    if (field === 'meal' || field === 'meals') {
      const meal = MEAL_OPTIONS.find(({ id }) => id === value);
      if (meal) return localizeMeal(meal, language).label;
    }
    if (values[value]) return t(...values[value]);
    return nameOf(value);
  }
  function snapshot(record: SyncRecord | null, selected: readonly string[]) {
    if (!record) return <p>{t('Запис відсутній або видалений', 'Record is missing or deleted')}</p>;
    if (record.collection === 'pantry') {
      const { quantity, unit } = record.data;
      return <p>{quantity === null ? t('Кількість не вказано', 'Quantity unknown')
        : `${quantity.toLocaleString(language)} ${unit && language === 'uk' ? ({ g: 'г', kg: 'кг', ml: 'мл', l: 'л', pcs: 'шт' } as const)[unit] : unit}`}</p>;
    }
    const shown = selected.includes('$record') ? Object.keys(record.data).filter((field) => Object.hasOwn(fields, field)) : selected;
    if (!shown.length) return <p>{title(record) ?? t('Запис збережено', 'Saved record')}</p>;
    return <dl className="space-y-1">{shown.map((field) => <div key={field}>
      <dt className="text-xs text-[var(--text-secondary)]">{fields[field] ? t(...fields[field]) : field}</dt>
      <dd className="whitespace-pre-wrap">{formatValue(field, Reflect.get(record.data, field))}</dd>
    </div>)}</dl>;
  }
  function date(value?: string) {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    return <time dateTime={value} className="mb-2 block text-xs text-[var(--text-secondary)]">
      {new Date(value).toLocaleString(language, { dateStyle: 'short', timeStyle: 'short' })}
    </time>;
  }

  return <ul className="space-y-3">
    {records.map((record) => {
      const descriptor = (record.after ?? record.before)!;
      const label = types[descriptor.collection] ?? ['Запис', 'Record'];
      const name = title(descriptor);
      return <li key={record.key} className="space-y-3 rounded-xl border border-[var(--border-hairline)] p-3 [overflow-wrap:anywhere]">
        <div>
          <p className="text-xs text-[var(--text-secondary)]">{t(...label)}</p>
          <h3 className="font-medium">{name ?? (record.fields[0] !== '$record' && fields[record.fields[0]]
            ? t(...fields[record.fields[0]]) : t(...label))}</h3>
        </div>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <div className="min-w-0 rounded-lg bg-[var(--bg-soft)] p-2.5 text-sm">
            <h4 className="font-semibold">{t('На цьому пристрої', 'On this device')}</h4>
            {date(stagedAt)}{snapshot(record.after, record.fields)}
          </div>
          <div className="min-w-0 rounded-lg bg-[var(--bg-soft)] p-2.5 text-sm">
            <h4 className="font-semibold">{t('У хмарі', 'In the cloud')}</h4>
            {date(record.updatedAt)}{snapshot(record.cloud, record.fields)}
          </div>
        </div>
        {!critical && <>
          <p className="text-sm text-[var(--text-secondary)]">{record.canKeepLocal
            ? t('Вибір застосовується до розбіжностей у цьому записі. Незалежні зміни з обох пристроїв збережуться.',
              'Your choice applies to the overlapping changes in this record. Independent changes from both devices are kept.')
            : t('Запис видалено в хмарі. Застаріле редагування не відновить його.',
              'This record was deleted in the cloud. The older edit cannot restore it.')}</p>
          <div className="flex flex-wrap gap-2">
            {record.canKeepLocal && <Button variant="outline" className="h-auto min-h-11 whitespace-normal"
              disabled={locked} onClick={() => onChoice(record.key, 'local')}>
              {t('Зберегти версію з цього пристрою', 'Keep this device’s version')}
            </Button>}
            <Button variant="outline" className="h-auto min-h-11 whitespace-normal"
              disabled={locked} onClick={() => onChoice(record.key, 'cloud')}>
              {t('Зберегти хмарну версію', 'Keep the cloud version')}
            </Button>
          </div>
        </>}
      </li>;
    })}
  </ul>;
}
