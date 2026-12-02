import type { AppLanguage } from '@/src/context/SettingsContext';
import type { RecipeAmount, RecipeNutrition, RecipeUnit } from '@/src/types/navigation';

const numberFormats = {
  uk: new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3, useGrouping: false }),
  en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, useGrouping: false }),
};

const plurals = {
  uk: new Intl.PluralRules('uk-UA'),
  en: new Intl.PluralRules('en-US'),
};

const servingsLabels = {
  uk: { one: 'порція', few: 'порції', many: 'порцій', other: 'порції' },
  en: { one: 'serving', other: 'servings' },
};

type CountUnit = Exclude<RecipeUnit, 'g' | 'ml'>;
type UnitLabel = string | (Partial<Record<Intl.LDMLPluralRule, string>> & { other: string });

const countLabels: Record<CountUnit, Record<AppLanguage, UnitLabel>> = {
  piece: { uk: 'шт.', en: { one: 'pc', other: 'pcs' } },
  tsp: { uk: 'ч. л.', en: 'tsp' },
  tbsp: { uk: 'ст. л.', en: 'tbsp' },
  clove: {
    uk: { one: 'зубчик', few: 'зубчики', many: 'зубчиків', other: 'зубчика' },
    en: { one: 'clove', other: 'cloves' },
  },
  pinch: {
    uk: { one: 'дрібка', few: 'дрібки', many: 'дрібок', other: 'дрібки' },
    en: { one: 'pinch', other: 'pinches' },
  },
  slice: {
    uk: { one: 'скибка', few: 'скибки', many: 'скибок', other: 'скибки' },
    en: { one: 'slice', other: 'slices' },
  },
  sprig: {
    uk: { one: 'гілочка', few: 'гілочки', many: 'гілочок', other: 'гілочки' },
    en: { one: 'sprig', other: 'sprigs' },
  },
  head: {
    uk: { one: 'голівка', few: 'голівки', many: 'голівок', other: 'голівки' },
    en: { one: 'head', other: 'heads' },
  },
  small_head: {
    uk: { one: 'невеликий качан', few: 'невеликі качани', many: 'невеликих качанів', other: 'невеликого качана' },
    en: { one: 'small head', other: 'small heads' },
  },
  large_sheet: {
    uk: { one: 'великий лист', few: 'великі листи', many: 'великих листів', other: 'великого листа' },
    en: { one: 'large sheet', other: 'large sheets' },
  },
};

const fractions: ReadonlyArray<readonly [number, string]> = [
  [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
  [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'],
];

function selectLabel(label: UnitLabel, value: number, language: AppLanguage): string {
  if (typeof label === 'string') return label;
  return label[plurals[language].select(value)] ?? label.other;
}

export function formatServings(servings: number, language: AppLanguage): string {
  return `${servings} ${selectLabel(servingsLabels[language], servings, language)}`;
}

export function scaleIngredientAmount(
  amount: RecipeAmount | null,
  baseServings: number,
  servings: number,
): RecipeAmount | null {
  if (amount === null) return null;
  return { unit: amount.unit, value: (amount.value * servings) / baseServings };
}

export function formatIngredientAmount(amount: RecipeAmount | null, language: AppLanguage): string {
  if (amount === null) return language === 'uk' ? 'За смаком' : 'To taste';

  const { value, unit } = amount;
  const format = numberFormats[language];
  if (unit === 'g' || unit === 'ml') {
    const rounded = value >= 1 ? Math.round(value) : Math.round(value * 100) / 100;
    const metricLabels = unit === 'g'
      ? { uk: ['г', 'кг'], en: ['g', 'kg'] }
      : { uk: ['мл', 'л'], en: ['mL', 'L'] };
    const [small, large] = metricLabels[language];
    if (rounded >= 1000) return `${format.format(rounded / 1000)} ${large}`;
    return `${rounded > 0 ? format.format(rounded) : `<${format.format(0.01)}`} ${small}`;
  }

  const whole = Math.floor(value);
  const fraction = fractions.find(([part]) => Math.abs(value - whole - part) < 1e-9);
  const rounded = Math.round(value * 100) / 100;
  const display = fraction
    ? `${whole || ''}${fraction[1]}`
    : rounded > 0 ? format.format(rounded) : `<${format.format(0.01)}`;
  return `${display} ${selectLabel(countLabels[unit][language], fraction ? value : rounded, language)}`;
}

export function scaleStepMeasurements(
  instruction: string,
  baseServings: number,
  servings: number,
  language: AppLanguage,
): string {
  if (servings === baseServings) return instruction;

  return instruction.replaceAll(/(\d+(?:[.,]\d+)?)\s+(г|мл|g|ml)(?!\p{L})/gu, (_, number, unit) => {
    const amount: RecipeAmount = {
      value: Number(number.replace(',', '.')),
      unit: unit === 'г' || unit === 'g' ? 'g' : 'ml',
    };
    return formatIngredientAmount(scaleIngredientAmount(amount, baseServings, servings), language);
  });
}

export function calculateRecipeNutritionTotal(
  nutrition: RecipeNutrition,
  servings: number,
): RecipeNutrition {
  return {
    kcal: nutrition.kcal * servings,
    proteinG: nutrition.proteinG * servings,
    fatG: nutrition.fatG * servings,
    carbsG: nutrition.carbsG * servings,
  };
}
