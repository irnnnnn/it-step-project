import type { AppLanguage } from '@/src/context/SettingsContext';
import type {
  DemoRecipe,
  HowItWorksStep,
  NavItem,
  RecipeStep,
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
  '/shopping-list': 'Shopping List',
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

export const CATEGORY_EN: Record<DemoRecipe['category'], string> = {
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
  chicken_thigh: { name: 'Boneless Chicken Thighs', unit: '1 kg' },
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
  oil: 'Sunflower / olive oil',
  tomato_paste: 'Tomato paste',
};

interface RecipeEnTranslation {
  title: string;
  imageAlt: string;
  servingsLabel: string;
  shortDescription: string;
  ingredients: { name: string; amount: string }[];
  steps: RecipeStep[];
  demoSteps?: RecipeStep[];
}

export const RECIPE_EN: Record<string, RecipeEnTranslation> = {
  'ukrainian-borscht': {
    title: 'Traditional Ukrainian Borscht',
    imageAlt: 'Rich ruby Ukrainian borscht in a ceramic bowl with sour cream, dill, and rye bread',
    servingsLabel: '6 servings',
    shortDescription:
      'Rich, aromatic borscht simmered with sweet beetroot, cabbage, tender potatoes, and fresh dill.',
    ingredients: [
      { name: 'Beef on the bone', amount: '500 g' },
      { name: 'Medium beetroot', amount: '2 pcs' },
      { name: 'Potatoes', amount: '4 pcs' },
      { name: 'White cabbage', amount: '300 g' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Tomato paste', amount: '2 tbsp' },
      { name: 'Garlic, dill, bay leaf', amount: 'to taste' },
      { name: 'Sour cream for serving', amount: '100 g' },
    ],
    steps: [
      { stepNumber: '01', title: 'Simmer the broth', instruction: 'Cover the beef with 2.5 L cold water, bring to a boil, skim the foam, and simmer gently for 40 minutes.' },
      { stepNumber: '02', title: 'Prep the vegetables', instruction: 'Dice the potatoes, finely shred the cabbage, grate the beetroot and carrot, and finely chop the onion.' },
      { stepNumber: '03', title: 'Saute the zazharka', instruction: 'Saute onion and carrot for 5 minutes, add beetroot and tomato paste with a ladle of broth, and braise covered for 10 minutes.' },
      { stepNumber: '04', title: 'Assemble the borscht', instruction: 'Cook the diced potatoes in the broth for 10 minutes, then stir in the cabbage and beetroot mix and simmer for another 10 minutes.' },
      { stepNumber: '05', title: 'Rest & serve', instruction: 'Stir in crushed garlic and chopped dill, let rest covered for 15 minutes, and serve with sour cream.' },
    ],
  },
  'vegetable-ragout': {
    title: 'Hearty Tomato Vegetable Ragout',
    imageAlt: 'Braised vegetable ragout with potatoes, zucchini, bell peppers, and fresh parsley',
    servingsLabel: '4 servings',
    shortDescription:
      'Light, colorful braised vegetables simmered in a bright tomato sauce with fresh garden herbs.',
    ingredients: [
      { name: 'Potatoes', amount: '400 g' },
      { name: 'Fresh zucchini', amount: '1 pc' },
      { name: 'Sweet bell peppers', amount: '2 pcs' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Ripe tomatoes', amount: '250 g' },
      { name: 'Oil, garlic, parsley', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Dice the vegetables', instruction: 'Peel potatoes and carrots and cut into even cubes alongside the zucchini, peppers, and onion.' },
      { stepNumber: '02', title: 'Saute the base', instruction: 'Warm oil in a deep skillet and saute the onion and carrot for 5 minutes until golden.' },
      { stepNumber: '03', title: 'Braise potatoes & peppers', instruction: 'Add potatoes and bell peppers with 100 ml water, cover, and simmer for 12 minutes.' },
      { stepNumber: '04', title: 'Finish with zucchini & herbs', instruction: 'Stir in zucchini, chopped tomatoes, salt, and pepper; simmer 10 minutes more and garnish with garlic and parsley.' },
    ],
    demoSteps: [
      { stepNumber: '01', title: 'Cut vegetables evenly', instruction: 'Peel potatoes and carrots and dice them into medium cubes along with zucchini, bell pepper, and onion.' },
      { stepNumber: '02', title: 'Saute the aromatics', instruction: 'Heat oil in a deep pan and saute onion and carrots for 5 minutes until lightly golden.' },
      { stepNumber: '03', title: 'Add potatoes & peppers', instruction: 'Stir in potatoes and sweet peppers, add 100 ml water or broth, and braise covered for 12 minutes.' },
      { stepNumber: '04', title: 'Simmer with zucchini & tomatoes', instruction: 'Add zucchini, diced ripe tomatoes, salt, and black pepper; simmer 10 minutes until tender.' },
      { stepNumber: '05', title: 'Brighten with herbs', instruction: 'Fold in minced garlic and fresh parsley off the heat and serve warm.' },
    ],
  },
  'homemade-plov': {
    title: 'Fragrant Homemade Plov',
    imageAlt: 'Fluffy golden plov with tender pork, julienned carrots, roasted garlic, and herbs',
    servingsLabel: '5 servings',
    shortDescription:
      'Fluffy long-grain rice cooked with seared pork, sweet carrots, cumin, and a whole garlic bulb.',
    ingredients: [
      { name: 'Long-grain rice', amount: '400 g' },
      { name: 'Pork shoulder', amount: '500 g' },
      { name: 'Carrots', amount: '2 large' },
      { name: 'Yellow onions', amount: '2 pcs' },
      { name: 'Whole garlic bulb', amount: '1 pc' },
      { name: 'Sunflower oil & spices', amount: '60 ml' },
    ],
    steps: [
      { stepNumber: '01', title: 'Rinse the rice', instruction: 'Rinse the rice 3–4 times in cool water until clear and soak for 15 minutes.' },
      { stepNumber: '02', title: 'Brown the pork', instruction: 'Sear pork pieces in hot oil in a heavy pot until browned, then add sliced onions.' },
      { stepNumber: '03', title: 'Simmer the zirvak', instruction: 'Add julienned carrots and spices with a splash of water and simmer for 15 minutes.' },
      { stepNumber: '04', title: 'Steam until fluffy', instruction: 'Spread rice on top, nestle in the whole garlic bulb, pour boiling water 1.5 cm above the rice, and steam covered for 20 minutes.' },
    ],
    demoSteps: [
      { stepNumber: '01', title: 'Rinse rice & prep cuts', instruction: 'Rinse rice until clear and soak 15 minutes. Cut meat into chunks, slice onions, and julienne carrots.' },
      { stepNumber: '02', title: 'Sear meat & onions', instruction: 'In a heavy dutch oven, sear pork until golden, add onions, and cook 5 minutes more.' },
      { stepNumber: '03', title: 'Build the zirvak base', instruction: 'Stir in carrots, cumin, turmeric, and salt; add hot water to barely cover and simmer 15 minutes.' },
      { stepNumber: '04', title: 'Layer rice & garlic', instruction: 'Spread drained rice evenly without stirring, press in the whole garlic head, and gently pour hot water 1.5 cm above the rice.' },
      { stepNumber: '05', title: 'Steam covered', instruction: 'Once surface water evaporates, seal tightly with a lid and steam on low heat for 15–20 minutes before fluffing.' },
    ],
  },
  'herb-chicken-veggies': {
    title: 'Herb-Roasted Chicken with Vegetables',
    imageAlt: 'Herb-roasted chicken breast fillet with zucchini, tomatoes, and fresh parsley',
    servingsLabel: '4 servings',
    shortDescription:
      'High-protein low-carb sheet-pan meal: juicy chicken fillet, zucchini, tomatoes, and fresh herbs.',
    ingredients: [
      { name: 'Chicken breast fillet', amount: '600 g' },
      { name: 'Fresh zucchini', amount: '1 pc' },
      { name: 'Ripe tomatoes', amount: '250 g' },
      { name: 'Young carrots', amount: '2 pcs' },
      { name: 'Oil & fresh herbs', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Season chicken & veggies', instruction: 'Rub chicken with salt, pepper, and oil; cut zucchini and carrots into chunky pieces.' },
      { stepNumber: '02', title: 'Arrange on one tray', instruction: 'Spread chicken, vegetables, and tomatoes in a single layer in a baking dish or air fryer basket.' },
      { stepNumber: '03', title: 'Roast until golden', instruction: 'Bake 20 minutes at 190°C in the oven or 15 minutes in an air fryer, then top with fresh herbs.' },
    ],
  },
  'breakfast-syrnyky': {
    title: 'Tender Cottage Cheese Syrnyky with Berries',
    imageAlt: 'Golden homemade syrnyky pancakes with sour cream and fresh berries',
    servingsLabel: '3 servings',
    shortDescription:
      'Warm classic cottage cheese pancakes ready in just 20 minutes — crisp outside and pillowy inside.',
    ingredients: [
      { name: 'Cottage cheese 9%', amount: '400 g' },
      { name: 'Chicken egg', amount: '1 pc' },
      { name: 'Wheat flour', amount: '3 tbsp' },
      { name: 'Butter for frying', amount: '20 g' },
      { name: 'Sour cream & berries', amount: 'to serve' },
    ],
    steps: [
      { stepNumber: '01', title: 'Mix the batter', instruction: 'Mash cottage cheese with a fork and combine with the egg, a pinch of salt, and 2 tbsp flour.' },
      { stepNumber: '02', title: 'Shape the patties', instruction: 'Form even round patties and lightly dust in the remaining flour.' },
      { stepNumber: '03', title: 'Pan-fry until golden', instruction: 'Cook for 3–4 minutes per side over medium heat. Serve warm with sour cream and berries.' },
    ],
  },
  'pumpkin-cream-soup': {
    title: 'Velvety Pumpkin & Carrot Cream Soup',
    imageAlt: 'Warm pumpkin cream soup in a clay bowl served with toasted rye croutons',
    servingsLabel: '4 servings',
    shortDescription:
      'Silky blended vegetable cream soup — naturally vegan, gluten-free, and deeply comforting.',
    ingredients: [
      { name: 'Peeled pumpkin', amount: '600 g' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Garlic cloves', amount: '2 pcs' },
      { name: 'Sunflower oil', amount: '2 tbsp' },
      { name: 'Rye bread for croutons', amount: '2 slices' },
    ],
    steps: [
      { stepNumber: '01', title: 'Simmer the vegetables', instruction: 'Dice pumpkin and carrot, saute with onion for 5 minutes, cover with water by 1 cm, and cook for 16 minutes.' },
      { stepNumber: '02', title: 'Blend until silky', instruction: 'Puree with a blender until completely smooth, seasoning with salt and spices.' },
      { stepNumber: '03', title: 'Serve with croutons', instruction: 'Toast diced rye bread in a dry skillet and scatter over the hot soup.' },
    ],
  },
  'tomato-basil-pasta': {
    title: 'Garlic & Herb Tomato Pasta',
    imageAlt: 'Homemade pasta tossed with fresh tomatoes, garlic, and garden herbs',
    servingsLabel: '2 servings',
    shortDescription:
      'A fast, vibrant 20-minute dinner tossed with ripe tomatoes, sautéed garlic, and olive oil.',
    ingredients: [
      { name: 'Durum wheat pasta', amount: '250 g' },
      { name: 'Ripe tomatoes', amount: '300 g' },
      { name: 'Garlic cloves', amount: '2 pcs' },
      { name: 'Oil & fresh herbs', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Boil the pasta', instruction: 'Cook pasta in salted water until al dente, reserving 50 ml of pasta cooking water.' },
      { stepNumber: '02', title: 'Simmer tomato sauce', instruction: 'Gently warm sliced garlic in oil, add diced tomatoes, and simmer for 7 minutes.' },
      { stepNumber: '03', title: 'Toss & serve', instruction: 'Combine pasta with the sauce and a splash of pasta water, then finish with fresh herbs.' },
    ],
  },
  'roasted-chicken-potatoes': {
    title: 'One-Pan Garlic Chicken & Roasted Potatoes',
    imageAlt: 'Roasted chicken fillet with crispy golden potatoes and garlic',
    servingsLabel: '4 servings',
    shortDescription:
      'A hearty family bake in the oven or multicooker with crispy garlic potatoes and zero fuss.',
    ingredients: [
      { name: 'Potatoes', amount: '700 g' },
      { name: 'Chicken breast fillet', amount: '550 g' },
      { name: 'Garlic cloves', amount: '4 pcs' },
      { name: 'Oil, salt, herbs', amount: '2 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Cut & marinate', instruction: 'Slice potatoes into wedges and chicken into chunks; toss with oil, salt, and dried herbs.' },
      { stepNumber: '02', title: 'Roast together', instruction: 'Add whole garlic cloves and bake for 35–40 minutes at 190°C until browned and crisp.' },
    ],
  },
  'baked-hake-lemon': {
    title: 'Lemon-Baked Hake with Tomatoes',
    imageAlt: 'Baked white fish fillet with fresh lemon slices, cherry tomatoes, and dill',
    servingsLabel: '3 servings',
    shortDescription:
      'Light, protein-packed white fish baked with lemon and cherry tomatoes — ideal for keto menus.',
    ingredients: [
      { name: 'Hake fillet', amount: '600 g' },
      { name: 'Fresh lemon', amount: '0.5 pc' },
      { name: 'Tomatoes', amount: '200 g' },
      { name: 'Dill & oil', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Prep the fish', instruction: 'Pat fillets dry, drizzle with lemon juice and oil, and season with salt.' },
      { stepNumber: '02', title: 'Add lemon & tomatoes', instruction: 'Arrange lemon slices and halved tomatoes around the fish in a baking dish.' },
      { stepNumber: '03', title: 'Bake 20 minutes', instruction: 'Roast at 185°C for 18–20 minutes and garnish with chopped fresh dill.' },
    ],
  },
  'buckwheat-meatballs': {
    title: 'Buckwheat with Meatballs in Tomato Sauce',
    imageAlt: 'Fluffy buckwheat groats with tender chicken meatballs in rich tomato gravy',
    servingsLabel: '4 servings',
    shortDescription:
      'Beloved comfort pairing of nutty roasted buckwheat and tender meatballs simmered in tomato gravy.',
    ingredients: [
      { name: 'Buckwheat groats', amount: '250 g' },
      { name: 'Minced pork & beef', amount: '450 g' },
      { name: 'Onion & carrot', amount: '1 each' },
      { name: 'Chicken egg', amount: '1 pc' },
      { name: 'Tomato paste', amount: '2 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Shape meatballs', instruction: 'Mix minced meat with egg, half the finely chopped onion, and salt; roll into small meatballs.' },
      { stepNumber: '02', title: 'Simmer tomato gravy', instruction: 'Saute remaining onion and carrot, stir in tomato paste and 250 ml water, add meatballs, and simmer 15 minutes.' },
      { stepNumber: '03', title: 'Cook buckwheat', instruction: 'Meanwhile simmer rinsed buckwheat in 1:2 water for 15 minutes and serve together.' },
    ],
  },
  'shakshuka-skillet': {
    title: 'Tomato & Bell Pepper Skillet Shakshuka',
    imageAlt: 'Poached eggs nestled in rich spiced tomato and pepper skillet sauce',
    servingsLabel: '2 servings',
    shortDescription:
      'Vibrant one-pan hot breakfast ready in 18 minutes — naturally gluten-free and keto-friendly.',
    ingredients: [
      { name: 'Chicken eggs', amount: '4 pcs' },
      { name: 'Ripe tomatoes', amount: '300 g' },
      { name: 'Sweet bell pepper', amount: '1 pc' },
      { name: 'Onion & garlic', amount: 'to taste' },
      { name: 'Bread for dipping', amount: '2 slices' },
    ],
    steps: [
      { stepNumber: '01', title: 'Saute peppers & onion', instruction: 'Cook diced onion and bell pepper for 5 minutes, then stir in minced garlic.' },
      { stepNumber: '02', title: 'Simmer tomato sauce', instruction: 'Add chopped tomatoes and cook 5 minutes until thickened and fragrant.' },
      { stepNumber: '03', title: 'Poach the eggs', instruction: 'Make 4 wells, crack in the eggs, cover, and cook 4 minutes until whites set and yolks stay runny.' },
    ],
  },
  'greek-fresh-salad': {
    title: 'Crisp Garden Salad with Cheese & Oil',
    imageAlt: 'Fresh salad of cucumbers, tomatoes, bell pepper, and cubed cheese',
    servingsLabel: '2 servings',
    shortDescription:
      'Crunchy seasonal vegetables tossed with diced cheese and herbs — no cooking required, 10 minutes flat.',
    ingredients: [
      { name: 'Fresh cucumbers', amount: '2 pcs' },
      { name: 'Tomatoes', amount: '2 pcs' },
      { name: 'Sweet bell pepper', amount: '1 pc' },
      { name: 'Hard or white cheese', amount: '100 g' },
      { name: 'Oil & fresh herbs', amount: '2 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Chop crisp veggies', instruction: 'Cut cucumbers, tomatoes, and bell pepper into bite-size chunks in a bowl.' },
      { stepNumber: '02', title: 'Toss with cheese & dressing', instruction: 'Fold in cubed cheese, chopped herbs, a pinch of salt, and sunflower or olive oil.' },
    ],
  },
  'crispy-chicken-lavash': {
    title: 'Crispy Chicken & Veggie Lavash Wrap',
    imageAlt: 'Golden toasted lavash wrap filled with seared chicken, cheese, and fresh cucumber',
    servingsLabel: '2 servings',
    shortDescription:
      'Quick high-protein lunch or snack made from crisp toasted lavash, chicken, cheese, and fresh veggies.',
    ingredients: [
      { name: 'Thin lavash flatbread', amount: '1 sheet' },
      { name: 'Chicken breast fillet', amount: '250 g' },
      { name: 'Cucumber & tomato', amount: '1 each' },
      { name: 'Hard cheese', amount: '60 g' },
      { name: 'Sour cream for spread', amount: '2 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Sear chicken strips', instruction: 'Saute sliced chicken fillet with salt and pepper for 6–7 minutes.' },
      { stepNumber: '02', title: 'Assemble the wrap', instruction: 'Spread herbed sour cream on lavash, layer chicken, cucumber, tomato, and grated cheese, and roll tightly.' },
      { stepNumber: '03', title: 'Toast until crisp', instruction: 'Toast 2 minutes per side in a dry skillet or air fryer until golden and crisp.' },
    ],
  },
  'oatmeal-banana-berries': {
    title: 'Creamy Milk Porridge with Banana & Berries',
    imageAlt: 'Warm morning porridge topped with caramelized banana slices and berries',
    servingsLabel: '2 servings',
    shortDescription:
      'Gentle sweet breakfast in 12 minutes — natural morning energy with ripe banana and berries.',
    ingredients: [
      { name: 'Rice or breakfast grain', amount: '120 g' },
      { name: 'Milk 2.5%', amount: '350 ml' },
      { name: 'Ripe banana', amount: '1 pc' },
      { name: 'Mixed berries', amount: '100 g' },
      { name: 'Butter', amount: '15 g' },
    ],
    steps: [
      { stepNumber: '01', title: 'Simmer in milk', instruction: 'Rinse grain, pour in hot milk, and simmer gently for 10–12 minutes until tender.' },
      { stepNumber: '02', title: 'Top with fruit', instruction: 'Stir in butter and top with sliced banana and fresh or thawed berries.' },
    ],
  },
  'turkey-stirfry-pepper': {
    title: 'Skillet Turkey with Sweet Peppers & Carrots',
    imageAlt: 'Juicy turkey strips pan-seared with bright peppers, carrots, and herbs',
    servingsLabel: '3 servings',
    shortDescription:
      'Lean high-protein weeknight stir-fry in one skillet with crisp bell peppers and carrots.',
    ingredients: [
      { name: 'Turkey fillet', amount: '500 g' },
      { name: 'Sweet bell peppers', amount: '2 pcs' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Garlic & oil', amount: '2 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Slice into strips', instruction: 'Cut turkey into thin strips and julienne the peppers and carrot.' },
      { stepNumber: '02', title: 'Stir-fry on high heat', instruction: 'Sear turkey for 6 minutes, add vegetables, and cook 7 minutes more until crisp-tender.' },
    ],
  },
  'pork-cabbage-stew': {
    title: 'Braised Cabbage with Pork & Tomato',
    imageAlt: 'Traditional braised cabbage with tender seared pork in tomato sauce',
    servingsLabel: '4 servings',
    shortDescription:
      'Classic Ukrainian home-style comfort dish of slow-braised cabbage and tender pork shoulder.',
    ingredients: [
      { name: 'White cabbage', amount: '700 g' },
      { name: 'Pork shoulder', amount: '400 g' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Tomato paste', amount: '2 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Brown the pork', instruction: 'Sear cubed pork with onion and carrot until lightly browned.' },
      { stepNumber: '02', title: 'Braise with cabbage', instruction: 'Toss in shredded cabbage and diluted tomato paste; cover and braise for 25 minutes.' },
    ],
  },
  'airfryer-chicken-thighs': {
    title: 'Crispy Air-Fryer Paprika Chicken Thighs',
    imageAlt: 'Golden roasted chicken thighs seasoned with paprika and herbs',
    servingsLabel: '4 servings',
    shortDescription:
      'Juicy inside and crispy outside chicken thighs with minimal oil — made for air fryer or oven.',
    ingredients: [
      { name: 'Boneless chicken thighs', amount: '700 g' },
      { name: 'Garlic cloves', amount: '3 pcs' },
      { name: 'Oil & paprika spices', amount: '1 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Season thighs', instruction: 'Coat thighs with salt, paprika, minced garlic, and a spoonful of oil.' },
      { stepNumber: '02', title: 'Air-fry or roast', instruction: 'Cook 20 minutes at 195°C in an air fryer or 28 minutes in the oven until crisp.' },
    ],
  },
  'potato-bacon-skillet': {
    title: 'Country-Style Fried Potatoes with Bacon & Dill',
    imageAlt: 'Golden pan-fried country potatoes with crispy bacon, garlic, and fresh dill',
    servingsLabel: '3 servings',
    shortDescription:
      'Golden crisp skillet potatoes tossed with smoky bacon, sweet onions, and fresh garden dill.',
    ingredients: [
      { name: 'Potatoes', amount: '700 g' },
      { name: 'Bacon or salo', amount: '150 g' },
      { name: 'Onion & garlic', amount: 'to taste' },
      { name: 'Fresh dill', amount: '1 bunch' },
    ],
    steps: [
      { stepNumber: '01', title: 'Crisp the bacon', instruction: 'Slice bacon into strips and render in a hot skillet until golden.' },
      { stepNumber: '02', title: 'Pan-fry potatoes', instruction: 'Add potato wedges and fry 15 minutes until crisp, tossing in onion, garlic, and dill at the end.' },
    ],
  },
  'cheese-omelette-herbs': {
    title: 'Fluffy Cheese & Tomato Herb Omelette',
    imageAlt: 'Fluffy golden omelette filled with melted cheese, fresh tomato, and herbs',
    servingsLabel: '2 servings',
    shortDescription:
      'Quick 12-minute protein breakfast with melted hard cheese and ripe tomatoes — great for keto.',
    ingredients: [
      { name: 'Chicken eggs', amount: '4 pcs' },
      { name: 'Milk 2.5%', amount: '80 ml' },
      { name: 'Hard cheese', amount: '60 g' },
      { name: 'Tomato & butter', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Whisk gently', instruction: 'Lightly beat eggs with milk and salt using a fork.' },
      { stepNumber: '02', title: 'Cook covered', instruction: 'Pour into melted butter, top with tomato slices and grated cheese, and cook covered for 5–6 minutes.' },
    ],
  },
  'vegan-buckwheat-veggies': {
    title: 'Merchant-Style Vegetable Buckwheat',
    imageAlt: 'Aromatic buckwheat groats simmered with carrots, sweet peppers, and herbs',
    servingsLabel: '3 servings',
    shortDescription:
      'Wholesome plant-based one-pot dinner without meat or gluten — comforting and budget-smart.',
    ingredients: [
      { name: 'Buckwheat groats', amount: '250 g' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Sweet bell pepper', amount: '1 pc' },
      { name: 'Tomato paste & oil', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Saute vegetables', instruction: 'Cook onion, carrot, and bell pepper in oil with tomato paste.' },
      { stepNumber: '02', title: 'Simmer with buckwheat', instruction: 'Add rinsed buckwheat and 500 ml boiling water; simmer covered for 15 minutes.' },
    ],
  },
  'pasta-creamy-chicken': {
    title: 'Creamy Sour-Cream Chicken & Cheese Pasta',
    imageAlt: 'Tender pasta coated in creamy cheese sauce with seared chicken and herbs',
    servingsLabel: '3 servings',
    shortDescription:
      'Silky family-favorite creamy pasta ready in 25 minutes that both adults and kids love.',
    ingredients: [
      { name: 'Durum wheat pasta', amount: '300 g' },
      { name: 'Chicken fillet', amount: '350 g' },
      { name: 'Sour cream 15%', amount: '150 g' },
      { name: 'Hard cheese', amount: '70 g' },
    ],
    steps: [
      { stepNumber: '01', title: 'Sear the chicken', instruction: 'Brown cubed chicken fillet with garlic in butter for 7 minutes.' },
      { stepNumber: '02', title: 'Simmer creamy sauce', instruction: 'Stir in sour cream, a splash of pasta water, and grated cheese for 3 minutes.' },
      { stepNumber: '03', title: 'Toss & serve', instruction: 'Fold in boiled pasta until glossy and serve immediately.' },
    ],
  },
  'cottage-cheese-apple-bake': {
    title: 'Flourless Cottage Cheese & Apple Bake',
    imageAlt: 'Tender baked cottage cheese casserole with sweet apples and sour cream',
    servingsLabel: '4 servings',
    shortDescription:
      'Light, airy gluten-free cottage cheese bake studded with sweet apples — ideal for breakfast.',
    ingredients: [
      { name: 'Cottage cheese 9%', amount: '500 g' },
      { name: 'Chicken eggs', amount: '2 pcs' },
      { name: 'Sweet apples', amount: '2 pcs' },
      { name: 'Sour cream 15%', amount: '3 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Blend the base', instruction: 'Whisk cottage cheese, eggs, and sour cream until creamy and smooth.' },
      { stepNumber: '02', title: 'Fold apples & bake', instruction: 'Stir in diced apples, transfer to a buttered dish, and bake 30 minutes at 180°C.' },
    ],
  },
  'zucchini-fritters': {
    title: 'Crispy Zucchini Fritters with Sour Cream',
    imageAlt: 'Golden homemade zucchini fritters served with garlic-dill sour cream',
    servingsLabel: '3 servings',
    shortDescription:
      'Light summer zucchini pancakes with fresh dill and cool garlic sour cream in 20 minutes.',
    ingredients: [
      { name: 'Fresh zucchini', amount: '2 pcs' },
      { name: 'Chicken egg', amount: '1 pc' },
      { name: 'Wheat flour', amount: '4 tbsp' },
      { name: 'Sour cream, dill, garlic', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Squeeze out moisture', instruction: 'Grate zucchini coarsely, salt lightly, wait 5 minutes, and squeeze dry.' },
      { stepNumber: '02', title: 'Pan-fry fritters', instruction: 'Mix with egg, flour, and dill; spoon into a hot skillet and fry 3 minutes per side.' },
    ],
  },
  'beef-goulash-puree': {
    title: 'Slow-Braised Beef Goulash with Mash',
    imageAlt: 'Tender slow-braised beef in rich tomato gravy with creamy mashed potatoes',
    servingsLabel: '4 servings',
    shortDescription:
      'Melt-in-your-mouth braised beef simmered in tomato gravy alongside buttery potato mash.',
    ingredients: [
      { name: 'Beef', amount: '500 g' },
      { name: 'Potatoes', amount: '700 g' },
      { name: 'Onion & tomato paste', amount: 'to taste' },
      { name: 'Butter & milk', amount: 'for mash' },
    ],
    steps: [
      { stepNumber: '01', title: 'Braise the beef', instruction: 'Sear beef cubes with onion, add tomato paste and water, and simmer gently for 45 minutes.' },
      { stepNumber: '02', title: 'Whip the mash', instruction: 'Boil potatoes until fork-tender and mash with warm milk and butter.' },
    ],
  },
  'banana-berry-smoothie': {
    title: 'Berry & Banana Milk Smoothie',
    imageAlt: 'Bright, frothy banana and berry smoothie bowl',
    servingsLabel: '2 servings',
    shortDescription:
      'Refreshing vitamin-packed snack whipped up in a blender in 5 minutes with zero added sugar.',
    ingredients: [
      { name: 'Ripe banana', amount: '1.5 pcs' },
      { name: 'Fresh or frozen berries', amount: '150 g' },
      { name: 'Cold milk 2.5%', amount: '300 ml' },
    ],
    steps: [
      { stepNumber: '01', title: 'Blend until frothy', instruction: 'Combine banana, berries, and cold milk in a blender and puree until silky.' },
    ],
  },
  'beetroot-garlic-salad': {
    title: 'Grated Beetroot Salad with Garlic & Sour Cream',
    imageAlt: 'Vibrant home-style beetroot salad dressed with garlic and sour cream',
    servingsLabel: '3 servings',
    shortDescription:
      'Simple, budget-friendly Ukrainian classic salad that pairs wonderfully with any main course.',
    ingredients: [
      { name: 'Red beetroot', amount: '3 pcs' },
      { name: 'Garlic cloves', amount: '2 pcs' },
      { name: 'Sour cream 15%', amount: '3 tbsp' },
    ],
    steps: [
      { stepNumber: '01', title: 'Cook & grate beetroot', instruction: 'Boil or microwave beets until tender, let cool, and grate finely.' },
      { stepNumber: '02', title: 'Dress & chill', instruction: 'Toss with pressed garlic, salt, and sour cream.' },
    ],
  },
  'meatball-soup': {
    title: 'Light Chicken Meatball & Potato Soup',
    imageAlt: 'Warm clear homemade soup with tender meatballs, potatoes, and fresh herbs',
    servingsLabel: '5 servings',
    shortDescription:
      'Gentle everyday soup ready in 30 minutes that kids and grown-ups equally adore.',
    ingredients: [
      { name: 'Minced chicken or pork-beef', amount: '350 g' },
      { name: 'Potatoes', amount: '4 pcs' },
      { name: 'Carrot & onion', amount: '1 each' },
      { name: 'Dill & parsley', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Simmer vegetables', instruction: 'Bring 2 L water to a simmer with diced potatoes, grated carrot, and sauteed onion.' },
      { stepNumber: '02', title: 'Poach meatballs', instruction: 'After 10 minutes drop in seasoned meatballs, simmer 10 minutes more, and top with herbs.' },
    ],
  },
  'cabbage-carrot-salad': {
    title: 'Crisp Cabbage, Cucumber & Carrot Slaw',
    imageAlt: 'Fresh crunchy vegetable salad with lemon dressing and dill',
    servingsLabel: '3 servings',
    shortDescription:
      'Crunchy vitamin slaw ready in 10 minutes — ultra-light, vegan, and great alongside meats or grains.',
    ingredients: [
      { name: 'White cabbage', amount: '350 g' },
      { name: 'Carrot & cucumber', amount: '1 each' },
      { name: 'Lemon juice, oil, dill', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Shred the cabbage', instruction: 'Thinly slice cabbage and lightly massage with a pinch of salt.' },
      { stepNumber: '02', title: 'Toss crisp veggies', instruction: 'Fold in grated carrot, julienned cucumber, dill, lemon juice, and oil.' },
    ],
  },
  'garlic-cheese-toasts': {
    title: 'Warm Melted Cheese & Tomato Garlic Toasts',
    imageAlt: 'Golden toasted bread topped with melted cheese and ripe tomatoes',
    servingsLabel: '2 servings',
    shortDescription:
      'Quick 10-minute hot snack baked in the oven, air fryer, or crisp-toasted on a skillet.',
    ingredients: [
      { name: 'Wheat or rye bread', amount: '4 slices' },
      { name: 'Hard cheese', amount: '80 g' },
      { name: 'Fresh tomato', amount: '1 pc' },
      { name: 'Garlic & butter', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Layer the toasts', instruction: 'Spread bread with garlic butter, add tomato slices, and top generously with cheese.' },
      { stepNumber: '02', title: 'Melt & toast', instruction: 'Bake 5–7 minutes in an oven or air fryer (or 2 minutes in microwave) until bubbly.' },
    ],
  },
  'keto-pork-zucchini': {
    title: 'Keto Garlic Pork & Zucchini Skillet',
    imageAlt: 'Seared pork strips sautéed with zucchini ribbons, herbs, and melted cheese',
    servingsLabel: '3 servings',
    shortDescription:
      'Rich low-carb keto skillet dinner cooked in one pan with melted cheese and fresh herbs.',
    ingredients: [
      { name: 'Pork shoulder', amount: '450 g' },
      { name: 'Large zucchini', amount: '1 pc' },
      { name: 'Hard cheese', amount: '60 g' },
      { name: 'Garlic & fresh herbs', amount: 'to taste' },
    ],
    steps: [
      { stepNumber: '01', title: 'Sear the pork', instruction: 'Slice pork thin and sear 10 minutes until golden brown.' },
      { stepNumber: '02', title: 'Finish with zucchini & cheese', instruction: 'Add sliced zucchini for 7 minutes, then scatter garlic, grated cheese, and fresh herbs.' },
    ],
  },
};

export function localizeRecipe<T extends DemoRecipe>(
  recipe: T,
  language: AppLanguage,
  isDemoVariant = false
): T {
  if (language === 'uk') return recipe;
  const tr = RECIPE_EN[recipe.id];
  if (!tr) {
    return {
      ...recipe,
      category: CATEGORY_EN[recipe.category] as T['category'],
    };
  }
  const steps =
    isDemoVariant && tr.demoSteps
      ? tr.demoSteps
      : recipe.steps.length === tr.steps.length
      ? tr.steps
      : tr.demoSteps ?? tr.steps;

  return {
    ...recipe,
    category: CATEGORY_EN[recipe.category] as T['category'],
    title: tr.title,
    imageAlt: tr.imageAlt,
    servingsLabel: tr.servingsLabel,
    shortDescription: tr.shortDescription,
    ingredients: recipe.ingredients.map((ing, idx) => ({
      ...ing,
      name: tr.ingredients[idx]?.name ?? ing.name,
      amount: tr.ingredients[idx]?.amount ?? ing.amount,
    })),
    steps,
  };
}

export function localizeProduct(
  product: SupermarketProduct,
  language: AppLanguage
): SupermarketProduct {
  if (language === 'uk') return product;
  const enInfo = PRODUCT_BY_PANTRY_EN[product.pantryMatchId];
  return {
    ...product,
    name: enInfo?.name ?? product.name,
    unit: enInfo?.unit ?? UNIT_EN_MAP[product.unit] ?? product.unit,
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
  return { ...item, label: PANTRY_ITEM_EN[item.id] ?? item.label };
}
