import type { Promotion, RecordedPrice, RetailPackage, RetailProduct } from '@/src/data/retailTypes';

export type SupermarketId =
  | 'atb'
  | 'silpo'
  | 'varus'
  | 'fozzy'
  | 'tavria'
  | 'kopiyka'
  | 'metro';

export type ProductCategory =
  | 'Усі'
  | 'Овочі та зелень'
  | 'Фрукти та ягоди'
  | 'М’ясо, птиця та риба'
  | 'Молочні продукти та яйця'
  | 'Хліб та випічка'
  | 'Бакалія та крупи'
  | 'Олії, соуси та спеції';

export interface SupermarketProduct {
  id: string;
  name: string;
  nameEn?: string;
  unit: string;
  category: Exclude<ProductCategory, 'Усі'>;
  priceUah: number;
  priceSource?: {
    checkedOn: string; url: string; offerName: string; validThrough?: string; region?: RecordedPrice['region'];
    promotion?: Promotion; manufacturer?: string;
  };
  lastRecordedPrice?: Extract<RecordedPrice, { status: 'verified' }>;
  retailProduct?: RetailProduct;
  package?: RetailPackage;
  price?: RecordedPrice;
  allergens?: AllergenId[];
  pantryMatchId: string;
}

export interface SupermarketInfo {
  id: SupermarketId;
  name: string;
  tagline: string;
  products: SupermarketProduct[];
}

export interface DinersState {
  adults: number;
  children: number;
}

export type MealTypeId = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MealOption {
  id: MealTypeId;
  label: string;
  description: string;
}

export type WeekDayId = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface WeekDayOption {
  id: WeekDayId;
  shortLabel: string;
  fullLabel: string;
}

export type KitchenApplianceId =
  | 'stove'
  | 'oven'
  | 'microwave'
  | 'airfryer'
  | 'blender'
  | 'multicooker'
  | 'waffle_iron';

export type StoredKitchenApplianceId = KitchenApplianceId | 'grill';

export interface KitchenAppliance {
  id: KitchenApplianceId;
  name: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
}

export type DietStyleId =
  | 'no_limits'
  | 'keto'
  | 'vegan'
  | 'vegetarian'
  | 'high_protein'
  | 'fasting'
  | 'gluten_free'
  | 'balanced';

export interface DietStyleOption {
  id: DietStyleId;
  label: string;
  description: string;
}

export type RecipeVibeId =
  | 'quick_simple'
  | 'home_classic'
  | 'fresh_veggies'
  | 'one_pan';

export interface RecipeVibeOption {
  id: RecipeVibeId;
  label: string;
  description: string;
}

export type AllergenId =
  | 'gluten'
  | 'dairy'
  | 'eggs'
  | 'fish'
  | 'shellfish'
  | 'peanuts'
  | 'tree_nuts'
  | 'soy'
  | 'sesame'
  | 'mustard'
  | 'celery'
  | 'honey';

export interface AllergenOption {
  id: AllergenId;
  label: string;
  hint: string;
}

export type DislikedFoodId =
  | 'onion'
  | 'garlic'
  | 'cilantro'
  | 'mushrooms'
  | 'eggplant'
  | 'zucchini'
  | 'olives'
  | 'bell_pepper'
  | 'liver'
  | 'pork_fat'
  | 'broccoli'
  | 'beetroot'
  | 'chili'
  | 'raisins';

export interface DislikedFoodOption {
  id: DislikedFoodId;
  label: string;
}

export type HomePantryCategoryId =
  | 'meat'
  | 'vegetables'
  | 'fruits'
  | 'bread'
  | 'dairy'
  | 'pantry'
  | 'seasonings';

export interface HomePantryItem {
  id: string;
  label: string;
  labelEn?: string;
  category: HomePantryCategoryId;
}

export interface HomePantryCategory {
  id: HomePantryCategoryId;
  label: string;
}
