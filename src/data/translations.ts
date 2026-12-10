import type { AppLanguage } from '@/src/context/SettingsContext';
import type {
  RecipeSummary,
  HowItWorksStep,
  NavItem,
} from '@/src/types/navigation';
import type {
  AllergenId,
  AllergenOption,
  DietStyleId,
  DietStyleOption,
  DislikedFoodId,
  DislikedFoodOption,
  HomePantryCategory,
  HomePantryCategoryId,
  HomePantryItem,
  KitchenAppliance,
  KitchenApplianceId,
  MealOption,
  MealTypeId,
  RecipeVibeId,
  RecipeVibeOption,
  SupermarketId,
  SupermarketInfo,
  SupermarketProduct,
  WeekDayId,
  WeekDayOption,
} from '@/src/types/supermarket';

export const BRAND_EN = 'Smakota';

export const BRAND_DESC_EN =
  'A thoughtful home-cooking companion that turns everyday ingredients from your fridge into warm, inspiring meals.';

export const NAV_EN: Record<NavItem['href'], string> = {
  '/': 'Home',
  '/cook': 'What to cook?',
  '/pantry': 'My Pantry',
  '/recipes': 'Recipes',
  '/cookbook': 'My Cookbook',
  '/menu': 'My Menu',
  '/account': 'My profile',
  '/shopping-list': 'Shopping List',
  '/assistant': 'Cooking assistant',
};

export const HERO_EN = {
  headlineLead: 'Delicious ideas',
  headlineAccent: 'from what you have at home',
  description:
    'Not sure what to cook? Discover fresh recipes from everyday ingredients, inspect macros and nutrition, and plan your weekly budget without overspending.',
  primaryCta: 'What to cook?',
  secondaryCta: 'Browse recipes',
  imageAlt:
    'Appetizing homemade roasted chicken fillet with seasonal vegetables, cherry tomatoes, and fresh herbs on a ceramic plate',
  imageNotes: ['Simple', 'With Macros', 'On Budget'],
  caption: 'Everyday home cooking',
};

export const HOW_IT_WORKS_EN: Record<
  HowItWorksStep['id'],
  { title: string; description: string }
> = {
  'add-products': {
    title: 'Add your pantry',
    description:
      'Check off the vegetables, grains, dairy, and spices already waiting in your fridge or kitchen shelves.',
  },
  'choose-recipe': {
    title: 'Pick a recipe',
    description:
      'Filter dishes by cooking time, macros & calories, dietary preferences, and ingredients you already own.',
  },
  'cook-dish': {
    title: 'Cook with ease',
    description:
      'Follow clear step-by-step instructions and plan exact store top-ups within your weekly grocery budget.',
  },
};

export const WASTE_BANNER_EN = {
  title: 'Less waste — more flavor',
  description:
    'When you cook from ingredients already at home, groceries stay fresh, dinner comes together faster, and your family budget goes further.',
  ctaLabel: 'Add your ingredients',
};

export const CATEGORY_EN: Record<RecipeSummary['category'], string> = {
  Сніданок: 'Breakfast',
  Обід: 'Lunch',
  Вечеря: 'Dinner',
  Перекус: 'Snack',
};

export const SUPERMARKET_META_EN: Record<
  SupermarketId,
  { name: string; tagline: string }
> = {
  atb: { name: 'ATB', tagline: 'Everyday value essentials' },
  silpo: { name: 'Silpo', tagline: 'Fresh produce & artisan bakery' },
  varus: { name: 'VARUS', tagline: 'Family groceries at fair prices' },
  fozzy: { name: 'Fozzy', tagline: 'Bulk & wholesale family savings' },
  tavria: { name: 'Tavria V', tagline: 'Fresh vegetables, meat & pantry staples' },
  kopiyka: { name: 'Kopiyka', tagline: 'Convenient neighborhood grocery shopping' },
  metro: { name: 'METRO', tagline: 'Large packs & smart unit pricing' },
};

export const PRODUCT_CATEGORY_EN: Record<
  SupermarketProduct['category'],
  string
> = {
  'Овочі та зелень': 'Vegetables & Herbs',
  'Фрукти та ягоди': 'Fruits & Berries',
  'М’ясо, птиця та риба': 'Meat, Poultry & Fish',
  'Молочні продукти та яйця': 'Dairy & Eggs',
  'Хліб та випічка': 'Bread & Bakery',
  'Бакалія та крупи': 'Grains & Pantry',
  'Олії, соуси та спеції': 'Oils, Sauces & Spices',
};

export const PRODUCT_BY_PANTRY_EN: Record<string, { name: string; unit: string }> = {
  potato: { name: 'Selected White Potatoes', unit: '1 kg' },
  beetroot: { name: 'Red Beetroot', unit: '1 kg' },
  carrot: { name: 'Fresh Carrots', unit: '1 kg' },
  onion: { name: 'Yellow Onions', unit: '1 kg' },
  cabbage: { name: 'White Cabbage', unit: '1 kg' },
  tomato: { name: 'Ripe Vine Tomatoes', unit: '500 g' },
  cucumber: { name: 'Crisp Cucumbers', unit: '500 g' },
  zucchini: { name: 'Fresh Zucchini', unit: '1 kg' },
  pepper: { name: 'Sweet Bell Peppers', unit: '500 g' },
  garlic: { name: 'Fresh Garlic Bulbs', unit: '150 g' },
  pumpkin: { name: 'Butternut Pumpkin', unit: '1 kg' },
  herbs: { name: 'Fresh Dill & Parsley', unit: '100 g' },
  apples: { name: 'Sweet Ukrainian Apples', unit: '1 kg' },
  bananas: { name: 'Ripe Bananas', unit: '1 kg' },
  lemon: { name: 'Fresh Lemons', unit: '250 g' },
  berries: { name: 'Frozen Berry Mix', unit: '300 g' },
  chicken_fillet: { name: 'Chilled Chicken Breast Fillet', unit: '1 kg' },
  chicken_thigh: { name: 'Chicken Thighs / Drumsticks', unit: '1 kg' },
  pork: { name: 'Boneless Pork Shoulder', unit: '1 kg' },
  beef: { name: 'Beef on the Bone / Ribs', unit: '1 kg' },
  turkey: { name: 'Chilled Turkey Fillet', unit: '600 g' },
  minced_meat: { name: 'Home-Style Minced Pork & Beef', unit: '500 g' },
  bacon_salo: { name: 'Smoked Bacon / Salo', unit: '200 g' },
  fish: { name: 'Frozen Hake Fillet', unit: '800 g' },
  eggs: { name: 'Chicken Eggs (Grade C1)', unit: '10 pcs' },
  milk: { name: 'Pasteurized Milk 2.5%', unit: '900 ml' },
  sour_cream: { name: 'Sour Cream 15%', unit: '350 g' },
  cottage_cheese: { name: 'Farmer Cottage Cheese 9%', unit: '350 g' },
  hard_cheese: { name: 'Aged Hard Cheese 45%', unit: '200 g' },
  butter: { name: 'Sweet Cream Butter 82.5%', unit: '180 g' },
  white_bread: { name: 'Sliced Wheat Bread', unit: '500 g' },
  rye_bread: { name: 'Artisan Rye Bread', unit: '400 g' },
  lavash: { name: 'Thin Armenian Lavash', unit: '240 g' },
  rice: { name: 'Long-Grain White Rice', unit: '1 kg' },
  buckwheat: { name: 'Roasted Buckwheat Groats', unit: '1 kg' },
  pasta: { name: 'Durum Wheat Pasta', unit: '500 g' },
  flour: { name: 'All-Purpose Wheat Flour', unit: '1 kg' },
  oil: { name: 'Refined Sunflower Oil', unit: '850 ml' },
  tomato_paste: { name: 'Concentrated Tomato Paste 25%', unit: '480 g' },
};

export const UNIT_EN_MAP: Record<string, string> = {
  '1 кг': '1 kg',
  '500 г': '500 g',
  '800 г': '800 g',
  '600 г': '600 g',
  '480 г': '480 g',
  '400 г': '400 g',
  '350 г': '350 g',
  '300 г': '300 g',
  '250 г': '250 g',
  '240 г': '240 g',
  '200 г': '200 g',
  '180 г': '180 g',
  '150 г': '150 g',
  '100 г': '100 g',
  '900 мл': '900 ml',
  '850 мл': '850 ml',
  '10 шт.': '10 pcs',
};

export const MEAL_EN: Record<MealTypeId, { label: string; description: string }> = {
  breakfast: {
    label: 'Breakfast',
    description: 'Quick, nourishing dishes for an energizing morning',
  },
  lunch: {
    label: 'Lunch',
    description: 'Warm soups, hearty sides, and satisfying midday meals',
  },
  dinner: {
    label: 'Dinner',
    description: 'Cozy, balanced home cooking for the evening table',
  },
  snack: {
    label: 'Snack',
    description: 'Light bites and refreshing ideas between main meals',
  },
};

export const WEEK_DAY_EN: Record<WeekDayId, { shortLabel: string; fullLabel: string }> = {
  mon: { shortLabel: 'Mon', fullLabel: 'Monday' },
  tue: { shortLabel: 'Tue', fullLabel: 'Tuesday' },
  wed: { shortLabel: 'Wed', fullLabel: 'Wednesday' },
  thu: { shortLabel: 'Thu', fullLabel: 'Thursday' },
  fri: { shortLabel: 'Fri', fullLabel: 'Friday' },
  sat: { shortLabel: 'Sat', fullLabel: 'Saturday' },
  sun: { shortLabel: 'Sun', fullLabel: 'Sunday' },
};

export const APPLIANCE_EN: Record<
  KitchenApplianceId,
  { name: string; description: string; imageAlt: string }
> = {
  stove: {
    name: 'Stovetop',
    description: 'For simmering soups, grains, braised stews, and pan-searing',
    imageAlt: 'Modern kitchen stovetop on a bright wooden countertop with a pot',
  },
  oven: {
    name: 'Oven',
    description: 'For roasting meats, fish, root vegetables, and warm bakes',
    imageAlt: 'Built-in kitchen oven with glass door and warm interior light',
  },
  microwave: {
    name: 'Microwave',
    description: 'For quick reheating, defrosting, and express bowls',
    imageAlt: 'Minimalist white microwave on a wooden kitchen counter',
  },
  airfryer: {
    name: 'Air Fryer',
    description: 'For crisp golden textures in minutes with minimal oil',
    imageAlt: 'Modern air fryer on a stone countertop next to fresh rosemary',
  },
  blender: {
    name: 'Blender',
    description: 'For velvety cream soups, smooth purees, sauces, and smoothies',
    imageAlt: 'Glass countertop blender next to fresh herbs and tomatoes',
  },
  multicooker: {
    name: 'Multicooker',
    description: 'For fluffy plov, slow-cooked stews, and hands-off grains',
    imageAlt: 'Light-toned multicooker with glass lid and fresh vegetables',
  },
  grill: {
    name: 'Charcoal Grill',
    description: 'For dishes cooked on a grate over hot coals',
    imageAlt: '',
  },
  waffle_iron: {
    name: 'Waffle Iron',
    description: 'For baking Belgian waffles',
    imageAlt: '',
  },
};

export const DIET_EN: Record<DietStyleId, { label: string; description: string }> = {
  no_limits: {
    label: 'No restrictions',
    description: 'Classic everyday home cooking without dietary limits',
  },
  keto: {
    label: 'Keto diet',
    description: 'Low-carb dishes focused on quality protein and healthy fats',
  },
  vegan: {
    label: 'Vegan',
    description: '100% plant-based meals with no meat, fish, dairy, or eggs',
  },
  vegetarian: {
    label: 'Vegetarian',
    description: 'Meat- and fish-free dishes including eggs and dairy',
  },
  high_protein: {
    label: 'High protein',
    description: 'Protein-rich meals for strength and lasting satiety',
  },
  fasting: {
    label: 'Plant-based / Fasting',
    description: 'Wholesome meat-free & dairy-free traditional comfort dishes',
  },
  gluten_free: {
    label: 'Gluten-free',
    description: 'Free from wheat flour, regular pasta, and gluten grains',
  },
  balanced: {
    label: 'Everyday balanced',
    description: 'Light, well-rounded daily meals from familiar staples',
  },
};

export const VIBE_EN: Record<RecipeVibeId, { label: string; description: string }> = {
  quick_simple: {
    label: 'Quick & easy',
    description: 'Ready in 25–30 minutes with straightforward, fuss-free steps',
  },
  home_classic: {
    label: 'Home classics',
    description: 'Hearty, comforting favorites just like mom used to make',
  },
  fresh_veggies: {
    label: 'Fresh & vibrant',
    description: 'More crisp vegetables, seasonal greens, and light plates',
  },
  one_pan: {
    label: 'One-pan meals',
    description: 'Cooked in a single pot or skillet with minimal cleanup after',
  },
};

export const ALLERGEN_EN: Record<AllergenId, { label: string; hint: string }> = {
  gluten: { label: 'Gluten', hint: 'Wheat, rye, barley' },
  dairy: { label: 'Dairy', hint: 'Milk, cheese, sour cream' },
  eggs: { label: 'Eggs', hint: 'Chicken & quail eggs' },
  fish: { label: 'Fish', hint: 'All types of fish' },
  shellfish: { label: 'Shellfish', hint: 'Shrimp, mussels, squid' },
  peanuts: { label: 'Peanuts', hint: 'Peanuts & peanut butter' },
  tree_nuts: { label: 'Tree nuts', hint: 'Walnuts, almonds, hazelnuts' },
  soy: { label: 'Soy', hint: 'Soy sauce, tofu' },
  sesame: { label: 'Sesame', hint: 'Seeds & sesame oil' },
  mustard: { label: 'Mustard', hint: 'Mustard seeds & sauces' },
  celery: { label: 'Celery', hint: 'Celery root & stalks' },
  honey: { label: 'Honey', hint: 'Bee honey products' },
};

export const DISLIKE_EN: Record<DislikedFoodId, string> = {
  onion: 'Onions',
  garlic: 'Garlic',
  cilantro: 'Cilantro',
  mushrooms: 'Mushrooms',
  eggplant: 'Eggplant',
  zucchini: 'Zucchini',
  olives: 'Olives',
  bell_pepper: 'Bell pepper',
  liver: 'Liver',
  pork_fat: 'Salo & fatty cuts',
  broccoli: 'Broccoli',
  beetroot: 'Beetroot',
  chili: 'Chili pepper',
  raisins: 'Raisins',
};

export const PANTRY_CATEGORY_EN: Record<HomePantryCategoryId, string> = {
  meat: 'Meat, Poultry & Fish',
  vegetables: 'Vegetables & Herbs',
  fruits: 'Fruits & Berries',
  bread: 'Bread & Bakery',
  dairy: 'Dairy & Eggs',
  pantry: 'Grains, Pasta & Pantry',
  seasonings: 'Oils, Sauces & Spices',
};

export const PANTRY_ITEM_EN: Record<string, string> = {
  chicken_fillet: 'Chicken fillet',
  chicken_thigh: 'Chicken thighs / drumsticks',
  pork: 'Pork',
  beef: 'Beef',
  turkey: 'Turkey',
  minced_meat: 'Minced meat',
  bacon_salo: 'Bacon / salo',
  fish: 'Fish',
  potato: 'Potatoes',
  carrot: 'Carrots',
  onion: 'Onions',
  beetroot: 'Beetroot',
  cabbage: 'Cabbage',
  tomato: 'Tomatoes',
  cucumber: 'Cucumbers',
  zucchini: 'Zucchini',
  pepper: 'Sweet pepper',
  garlic: 'Garlic',
  pumpkin: 'Pumpkin',
  herbs: 'Dill & parsley',
  apples: 'Apples',
  bananas: 'Bananas',
  lemon: 'Lemon',
  berries: 'Berries (fresh or frozen)',
  white_bread: 'Wheat bread',
  rye_bread: 'Rye bread',
  lavash: 'Lavash flatbread',
  eggs: 'Eggs',
  milk: 'Milk',
  sour_cream: 'Sour cream',
  cottage_cheese: 'Cottage cheese',
  hard_cheese: 'Hard cheese',
  butter: 'Butter',
  rice: 'Rice',
  buckwheat: 'Buckwheat',
  pasta: 'Pasta',
  flour: 'Flour',
  oil: 'Sunflower oil',
  tomato_paste: 'Tomato paste',
};

export function localizeRecipe<T extends RecipeSummary>(recipe: T, language: AppLanguage): T {
  if (language === 'uk') return recipe;
  const { ingredients, ...english } = recipe.english;
  return {
    ...recipe,
    ...english,
    ingredients: recipe.ingredients.map((item, index) => ({ ...item, ...ingredients[index] })),
    category: CATEGORY_EN[recipe.category] as T['category'],
  };
}

export function localizeProduct(
  product: SupermarketProduct,
  language: AppLanguage
): SupermarketProduct {
  if (language === 'uk') return product;
  const enInfo = PRODUCT_BY_PANTRY_EN[product.pantryMatchId];
  const localizedUnit = UNIT_EN_MAP[product.unit] ?? product.unit
    .replace(/ кг$/, ' kg')
    .replace(/ г$/, ' g')
    .replace(/ мл$/, ' ml')
    .replace(/ л$/, ' L')
    .replace(/ шт\.$/, product.unit === '1 шт.' ? ' pc' : ' pcs');
  return {
    ...product,
    name: product.priceSource
      ? product.nameEn ?? PANTRY_ITEM_EN[product.pantryMatchId] ?? product.name
      : enInfo?.name ?? product.nameEn ?? product.name,
    unit: localizedUnit,
    category: PRODUCT_CATEGORY_EN[product.category] as SupermarketProduct['category'],
  };
}

export function localizeStore(
  store: SupermarketInfo,
  language: AppLanguage
): SupermarketInfo {
  if (language === 'uk') return store;
  const meta = SUPERMARKET_META_EN[store.id];
  return {
    ...store,
    name: meta?.name ?? store.name,
    tagline: meta?.tagline ?? store.tagline,
    products: store.products.map((prod) => localizeProduct(prod, language)),
  };
}

export function localizeMeal(meal: MealOption, language: AppLanguage): MealOption {
  if (language === 'uk') return meal;
  return { ...meal, ...MEAL_EN[meal.id] };
}

export function localizeWeekDay(day: WeekDayOption, language: AppLanguage): WeekDayOption {
  if (language === 'uk') return day;
  return { ...day, ...WEEK_DAY_EN[day.id] };
}

export function localizeAppliance(
  appliance: KitchenAppliance,
  language: AppLanguage
): KitchenAppliance {
  if (language === 'uk') return appliance;
  return { ...appliance, ...APPLIANCE_EN[appliance.id] };
}

export function localizeDiet(
  diet: DietStyleOption,
  language: AppLanguage
): DietStyleOption {
  if (language === 'uk') return diet;
  return { ...diet, ...DIET_EN[diet.id] };
}

export function localizeVibe(
  vibe: RecipeVibeOption,
  language: AppLanguage
): RecipeVibeOption {
  if (language === 'uk') return vibe;
  return { ...vibe, ...VIBE_EN[vibe.id] };
}

export function localizeAllergen(
  allergen: AllergenOption,
  language: AppLanguage
): AllergenOption {
  if (language === 'uk') return allergen;
  return { ...allergen, ...ALLERGEN_EN[allergen.id] };
}

export function localizeDislike(
  dislike: DislikedFoodOption,
  language: AppLanguage
): DislikedFoodOption {
  if (language === 'uk') return dislike;
  return { ...dislike, label: DISLIKE_EN[dislike.id] };
}

export function localizePantryCategory(
  category: HomePantryCategory,
  language: AppLanguage
): HomePantryCategory {
  if (language === 'uk') return category;
  return { ...category, label: PANTRY_CATEGORY_EN[category.id] };
}

export function localizePantryItem(
  item: HomePantryItem,
  language: AppLanguage
): HomePantryItem {
  if (language === 'uk') return item;
  return { ...item, label: item.labelEn ?? PANTRY_ITEM_EN[item.id] ?? item.label };
}
