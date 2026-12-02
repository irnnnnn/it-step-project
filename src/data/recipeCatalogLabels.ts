import type { AppLanguage } from '@/src/context/SettingsContext';
import type { RecipeDifficulty, RecipeDishType } from '@/src/data/plannerRecipes';

export const RECIPE_DIFFICULTIES: Record<RecipeDifficulty, Record<AppLanguage, string>> = {
  easy: { uk: 'Легкий', en: 'Easy' },
  medium: { uk: 'Середній', en: 'Medium' },
  hard: { uk: 'Складний', en: 'Advanced' },
};

export const RECIPE_DISH_TYPES: Record<RecipeDishType, Record<AppLanguage, string>> = {
  main: { uk: 'Основна страва', en: 'Main dish' },
  soup: { uk: 'Суп', en: 'Soup' },
  salad: { uk: 'Салат', en: 'Salad' },
  side: { uk: 'Гарнір', en: 'Side dish' },
  starter: { uk: 'Закуска', en: 'Appetizer' },
  dessert: { uk: 'Десерт', en: 'Dessert' },
  bread: { uk: 'Хліб і несолодка випічка', en: 'Bread & savory baking' },
  drink: { uk: 'Напій', en: 'Drink' },
  sauce: { uk: 'Соус або намазка', en: 'Sauce or spread' },
};

const originGroups: Record<string, Record<AppLanguage, string>> = {
  home: { uk: 'Домашня кухня', en: 'Home cooking' },
  central_asia: { uk: 'Центральна Азія', en: 'Central Asia' },
  maghreb: { uk: 'Магриб', en: 'Maghreb' },
  levant: { uk: 'Левант', en: 'Levant' },
  balkans: { uk: 'Балкани', en: 'Balkans' },
  australia_new_zealand: { uk: 'Австралія та Нова Зеландія', en: 'Australia & New Zealand' },
};

const countryNames = {
  uk: new Intl.DisplayNames('uk', { type: 'region' }),
  en: new Intl.DisplayNames('en', { type: 'region' }),
};

export function getRecipeOriginLabel(origin: string, language: AppLanguage): string {
  return originGroups[origin]?.[language] ?? countryNames[language].of(origin) ?? origin;
}
