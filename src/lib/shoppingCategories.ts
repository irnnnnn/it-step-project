import type { CustomShoppingItem } from '@/src/lib/shoppingBasket';

export const shoppingGroups = [
  { value: 'Овочі та зелень', uk: 'Овочі та фрукти', en: 'Fruit and vegetables' },
  { value: 'М’ясо, птиця та риба', uk: 'М’ясо та риба', en: 'Meat and fish' },
  { value: 'Молочні продукти та яйця', uk: 'Молочні продукти', en: 'Dairy and eggs' },
  { value: 'Бакалія та крупи', uk: 'Бакалія', en: 'Pantry staples' },
  { value: 'Хліб та випічка', uk: 'Хліб та випічка', en: 'Bread and bakery' },
  { value: 'Заморожені продукти', uk: 'Заморожені продукти', en: 'Frozen food' },
  { value: 'Інше', uk: 'Спеції та інше', en: 'Spices and other items' },
] as const;

export function shoppingGroup(category: CustomShoppingItem['category'] | undefined, offerName?: string) {
  if (category === 'Заморожені продукти' || (offerName && /заморожен|(?:^|\s)морозиво(?:\s|$)|\bfrozen\b/i.test(offerName))) return 'Заморожені продукти';
  if (category === 'Фрукти та ягоди') return 'Овочі та зелень';
  if (!category || category === 'Олії, соуси та спеції') return 'Інше';
  return category;
}

export const pantryShoppingGroups = {
  vegetables: 'Овочі та зелень',
  fruits: 'Овочі та зелень',
  meat: 'М’ясо, птиця та риба',
  dairy: 'Молочні продукти та яйця',
  pantry: 'Бакалія та крупи',
  bread: 'Хліб та випічка',
  seasonings: 'Інше',
} as const;
