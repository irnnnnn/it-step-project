import type { RecipeUnit } from '@/src/types/navigation';

// USDA FoodData Central SR Legacy household measures (grams per unit).
// https://fdc.nal.usda.gov/download-datasets
// FDC record IDs are included so sizes and densities can be checked.
// Use these for cost estimates. Pantry and the shopping list use measured units.
export const INGREDIENT_PORTION_WEIGHTS: Partial<Record<string, Partial<Record<RecipeUnit, number>>>> = {
  allspice: { ml: 1.9 / 5 }, // 171315, ground
  apples: { piece: 182 }, // 171688, medium
  baking_powder: { ml: 4.6 / 5 }, // 172804, double-acting
  bananas: { piece: 118 }, // 173944, medium
  beetroot: { piece: 82 }, // 169145
  black_pepper: { ml: 2.3 / 5, pinch: 0.1 }, // 170931, ground, dash
  brown_sugar: { ml: 3 / 5 }, // 168833, unpacked
  butter: { ml: 14.2 / 15 }, // 173430
  cabbage: { small_head: 714 }, // 169975, small head
  capers: { ml: 8.6 / 15 }, // 172238
  cardamom: { ml: 2 / 5 }, // 170919
  carrot: { piece: 61 }, // 170393, medium
  celery: { piece: 40 }, // 169988, medium stalk
  cilantro: { sprig: 20 / 9 }, // 169997
  cinnamon: { ml: 2.6 / 5 }, // 171320, ground
  coriander: { ml: 1.8 / 5 }, // 170922, seeds
  corn_starch: { ml: 128 / 240 }, // 169698
  cream: { ml: 238 / 240 }, // 170859, fluid
  cucumber: { piece: 301 }, // 168409
  cumin: { ml: 2.1 / 5 }, // 170923, seeds
  curry_powder: { ml: 2 / 5 }, // 170924
  eggs: { piece: 50 }, // 171287, large
  eggplant: { piece: 548 }, // 169228, unpeeled
  fenugreek: { ml: 3.7 / 5 }, // 171324
  flour: { ml: 125 / 240 }, // 168936, all-purpose
  garlic: { clove: 3 }, // 169230
  ginger: { ml: 2 / 5 }, // 169231
  kefir: { ml: 243 / 240 }, // 170904, cultured low-fat kefir
  light_cream: { ml: 242 / 240 }, // 171255, light cream proxy
  whipping_cream: { ml: 238 / 240 }, // 170859, heavy cream before whipping
  leek: { piece: 89 }, // 169246
  lemon: { piece: 58 }, // 167746, small whole fruit. Juice needs a separate yield.
  lime: { piece: 67 }, // 168155
  marjoram: { ml: 0.6 / 5 }, // 170928, dried
  milk: { ml: 244 / 240 }, // 171267
  miso: { ml: 17 / 15 }, // 172442
  mustard: { ml: 5 / 5 }, // 172234, prepared
  oats: { ml: 81 / 240 }, // 173904, rolled, dry
  oil: { ml: 13.6 / 15 }, // 171025, sunflower
  olive_oil: { ml: 13.5 / 15 }, // 171413
  onion: { piece: 110 }, // 170000, medium
  oregano: { ml: 1 / 5 }, // 171328, dried leaves
  paprika: { ml: 2.3 / 5 }, // 171329
  parsley: { sprig: 1 }, // 170416
  pepper: { piece: 119 }, // 170108, medium
  pita: { piece: 60 }, // 174915, large
  potato: { piece: 213 }, // 170026, medium
  rye_bread: { slice: 32 }, // 172684, regular
  salt: { ml: 6 / 5, pinch: 0.4 }, // 173468, table salt, dash
  sesame: { ml: 9 / 15 }, // 170150
  soda: { ml: 4.6 / 5 }, // 175040, baking soda
  sour_cream: { ml: 230 / 240 }, // 171257
  spring_onion: { piece: 15 }, // 170005, medium
  sugar: { ml: 4.2 / 5 }, // 169655, granulated
  tahini: { ml: 15 / 15 }, // 170189
  thyme: { ml: 1 / 5 }, // 170938, dried leaves
  tomato: { piece: 123 }, // 170457, medium
  tomato_paste: { ml: 16 / 15 }, // 170459
  turmeric: { ml: 3 / 5 }, // 172231
  white_bread: { slice: 29 }, // 174924, white bread
  yeast: { ml: 4 / 5 }, // 175043, active dry
  yogurt: { ml: 245 / 240 }, // 171284
  zucchini: { piece: 196 }, // 169291, medium
};
