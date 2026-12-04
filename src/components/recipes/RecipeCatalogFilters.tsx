import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { RECIPE_COLLECTIONS } from '@/src/data/recipeCollections';
import { KITCHEN_APPLIANCES } from '@/src/data/planner';
import type { RecipeDifficulty, RecipeDishType } from '@/src/data/plannerRecipes';
import { getRecipeOriginLabel, RECIPE_DIFFICULTIES, RECIPE_DISH_TYPES } from '@/src/data/recipeCatalogLabels';
import { localizeAppliance } from '@/src/data/translations';
import type { RecipeCatalogFilters, RecipeCatalogSort } from '@/src/lib/recipeCatalog';

const inputClassName = 'h-10 w-full min-w-0 rounded-lg border border-[#D2DDD4] bg-[#FDFCFA] px-3 text-sm text-[#222B24] placeholder:text-[#627167] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#181F1A] dark:text-[#F1F5F1] dark:placeholder:text-[#A9B8AC]';
const labelClassName = 'flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-[#4A584D] dark:text-[#C5D1C7]';

type Option<Value extends string> = Readonly<{ value: Value; label: string }>;

function FilterSelect<Value extends string>({ label, value, options, onChange }: {
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
}) {
  return (
    <label className={labelClassName}>
      <span>{label}</span>
      <select className={inputClassName} value={value} onChange={(event) => {
        const selected = options.find((option) => option.value === event.target.value);
        if (selected) onChange(selected.value);
      }}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function NumberLimit({ label, value, step = '1', onChange }: {
  label: string;
  value: string;
  step?: string;
  onChange: (value: string) => void;
}) {
  const { t } = useSettings();
  return (
    <label className={labelClassName}>
      <span>{label}</span>
      <input
        className={inputClassName}
        type="number"
        min="0"
        step={step}
        inputMode={step === '1' ? 'numeric' : 'decimal'}
        placeholder={t('Без ліміту', 'No limit')}
        value={value}
        onChange={(event) => {
          const input = event.currentTarget;
          onChange(input.validity.rangeUnderflow ? '0' : input.value);
        }}
      />
    </label>
  );
}

export function RecipeCollectionSelect({ value, onChange }: {
  value: RecipeCatalogFilters['collection'];
  onChange: (value: RecipeCatalogFilters['collection']) => void;
}) {
  const { language, t } = useSettings();
  return (
    <FilterSelect<RecipeCatalogFilters['collection']>
      label={t('Добірка', 'Collection')}
      value={value}
      onChange={onChange}
      options={[
        { value: 'any', label: t('Усі добірки', 'All collections') },
        ...RECIPE_COLLECTIONS.map(({ id, uk, en }) => ({ value: id, label: language === 'uk' ? uk : en })),
      ]}
    />
  );
}

export function RecipeSortSelect({ value, emptyPantry, onChange }: {
  value: RecipeCatalogSort;
  emptyPantry: boolean;
  onChange: (value: RecipeCatalogSort) => void;
}) {
  const { t } = useSettings();
  return (
    <FilterSelect<RecipeCatalogSort>
      label={t('Сортування', 'Sort by')}
      value={value}
      onChange={onChange}
      options={[
        { value: 'pantry', label: emptyPantry ? t('Прості страви спочатку', 'Simple dishes first') : t('Відповідність запасам', 'Pantry match') },
        { value: 'price', label: t('Вартість порції · від нижчої', 'Serving cost · lowest first') },
        { value: 'price_desc', label: t('Вартість порції · від вищої', 'Serving cost · highest first') },
        { value: 'purchase', label: t('Вартість покупок · від нижчої', 'Grocery cost · lowest first') },
        { value: 'purchase_desc', label: t('Вартість покупок · від вищої', 'Grocery cost · highest first') },
        { value: 'calories', label: t('Калорійність · від нижчої', 'Calories · lowest first') },
        { value: 'calories_desc', label: t('Калорійність · від вищої', 'Calories · highest first') },
        { value: 'time', label: t('Час · від найкоротшого', 'Time · shortest first') },
        { value: 'time_desc', label: t('Час · від найдовшого', 'Time · longest first') },
      ]}
    />
  );
}

export function RecipeCatalogFilterPanel({ filters, origins, active, onChange }: {
  filters: RecipeCatalogFilters;
  origins: readonly string[];
  active: number;
  onChange: <Key extends keyof RecipeCatalogFilters>(key: Key, value: RecipeCatalogFilters[Key]) => void;
}) {
  const { language, t } = useSettings();
  const any = { value: 'any', label: t('Будь-які', 'Any') } as const;
  const originOptions = origins.map((value) => ({ value, label: getRecipeOriginLabel(value, language) }))
    .sort((a, b) => a.label.localeCompare(b.label, language));
  const difficulties = (Object.keys(RECIPE_DIFFICULTIES) as RecipeDifficulty[])
    .map((value) => ({ value, label: RECIPE_DIFFICULTIES[value][language] }));
  const dishTypes = (Object.keys(RECIPE_DISH_TYPES) as RecipeDishType[])
    .map((value) => ({ value, label: RECIPE_DISH_TYPES[value][language] }));

  return (
    <details className="group rounded-2xl border border-[#E3EAE4] bg-[#EDF4EE]/45 dark:border-[#2A372D] dark:bg-[#202A22]/60">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-[#222B24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:text-[#F1F5F1] [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-[#568362] dark:text-[#82B38E]" aria-hidden="true" />
          {t('Додаткові фільтри', 'More filters')}
          {active > 0 && <span className="rounded-full bg-[#DCE9DE] px-2 text-xs tabular-nums dark:bg-[#304436]">{active}</span>}
        </span>
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="grid grid-cols-1 gap-4 border-t border-[#E3EAE4] p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-[#2A372D]">
        <NumberLimit label={t('Загальний час до, хв', 'Total time up to (min)')} value={filters.maxMinutes} onChange={(value) => onChange('maxMinutes', value)} />
        <FilterSelect label={t('Рівень складності', 'Difficulty')} value={filters.difficulty} options={[any, ...difficulties]} onChange={(value) => onChange('difficulty', value)} />
        <NumberLimit label={t('Калорійність порції до, ккал', 'Calories per serving up to')} value={filters.maxCalories} onChange={(value) => onChange('maxCalories', value)} />
        <NumberLimit label={t('Вартість порції до, ₴', 'Serving cost up to (UAH)')} value={filters.maxPrice} step="0.01" onChange={(value) => onChange('maxPrice', value)} />
        <NumberLimit label={t('Вартість необхідних покупок до, ₴', 'Required grocery cost up to (UAH)')} value={filters.maxPurchaseCost} step="0.01" onChange={(value) => onChange('maxPurchaseCost', value)} />
        <NumberLimit label={t('Кількість відсутніх продуктів до', 'Missing ingredients up to')} value={filters.maxMissing} onChange={(value) => onChange('maxMissing', value)} />
        <FilterSelect label={t('Кухня або країна', 'Cuisine or country')} value={filters.origin} options={[any, ...originOptions]} onChange={(value) => onChange('origin', value)} />
        <FilterSelect<RecipeCatalogFilters['appliance']>
          label={t('Необхідна техніка', 'Required appliance')}
          value={filters.appliance}
          options={[
            any,
            { value: 'none', label: t('Без техніки', 'No appliances') },
            ...KITCHEN_APPLIANCES.map((appliance) => ({ value: appliance.id, label: localizeAppliance(appliance, language).name })),
          ]}
          onChange={(value) => onChange('appliance', value)}
        />
        <FilterSelect label={t('Тип страви', 'Dish type')} value={filters.dishType} options={[any, ...dishTypes]} onChange={(value) => onChange('dishType', value)} />
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[#222B24] sm:col-span-2 dark:text-[#F1F5F1]">
          <input type="checkbox" className="size-4 accent-[#568362]" checked={filters.pantryOnly} onChange={(event) => onChange('pantryOnly', event.target.checked)} />
          {t('Усі інгредієнти є вдома', 'All ingredients in the pantry')}
        </label>
        <p className="text-xs leading-relaxed text-[#5C695F] sm:col-span-2 dark:text-[#A9B8AC]">
          {t('Час включає очікування. Ліміт вартості застосовується до рецептів із повною оцінкою для інгредієнтів із зазначеною кількістю.',
             'Time includes waiting. The price limit uses complete estimates for ingredients with listed quantities.')}
        </p>
      </div>
    </details>
  );
}
