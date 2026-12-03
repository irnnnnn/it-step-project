import { HOME_PANTRY_CATEGORIES, HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { localizePantryCategory, localizePantryItem } from '@/src/data/translations';
import { normalizeRecipeSearch } from '@/src/lib/recipeSearch';
import type { AppLanguage } from '@/src/context/SettingsContext';
import type { HomePantryItem } from '@/src/types/supermarket';

const commonIds = [
  'eggs', 'milk', 'potato', 'onion', 'carrot', 'chicken_fillet', 'tomato', 'cucumber',
  'garlic', 'butter', 'oil', 'rice', 'pasta', 'flour', 'hard_cheese', 'cabbage',
  'apples', 'bananas', 'white_bread', 'sour_cream', 'buckwheat', 'oats', 'salt', 'black_pepper',
  'olive_oil', 'sugar', 'yogurt', 'lemon', 'cottage_cheese', 'chicken_thigh', 'pepper', 'zucchini',
  'beetroot', 'tomato_paste', 'parsley', 'dill', 'mushrooms', 'tomato_sauce', 'tinned_tomatoes',
];

const synonyms: Record<string, string[]> = {
  chicken_fillet: ['куряча грудка', 'філе курки', 'курка', 'курятина', 'chicken breast'],
  chicken_thigh: ['курячі ніжки', 'куряча гомілка', 'стегенце', 'chicken drumsticks', 'chicken legs'],
  minced_meat: ['мелений фарш', 'мелене м’ясо', 'ground meat', 'mince'],
  fish: ['хек', 'минтай', 'pollock', 'hake', 'white fish'],
  potato: ['бульба', 'бараболя', 'картоплина', 'potatoes', 'spud'],
  beetroot: ['буряки', 'бурячок', 'beets'],
  tomato: ['томат', 'томати', 'помідор', 'tomatoes'],
  tinned_tomatoes: ['консервовані помідори', 'томати у власному соку', 'tinned tomatoes', 'canned tomatoes'],
  cucumber: ['огірок', 'cucumbers'],
  zucchini: ['цукіні', 'кабачки', 'courgette', 'summer squash'],
  pepper: ['болгарський перець', 'паприка свіжа', 'bell pepper', 'sweet pepper', 'capsicum'],
  chilli: ['чилі', 'чілі', 'перець чилі', 'chili', 'hot pepper'],
  cilantro: ['коріандр свіжий', 'зелень коріандру', 'coriander leaves', 'fresh coriander'],
  coriander: ['насіння коріандру', 'coriander seed', 'ground coriander'],
  spring_onion: ['зелена цибуля', 'цибуля перо', 'scallion', 'green onion'],
  eggplant: ['баклажани', 'синенькі', 'aubergine'],
  napa_cabbage: ['пекінка', 'китайська капуста', 'chinese cabbage', 'napa'],
  lettuce: ['листя салату', 'салатна зелень', 'leaf lettuce'],
  ginger: ['імбирний корінь', 'ginger root'],
  apples: ['яблуко', 'apple'],
  bananas: ['банан', 'banana'],
  berries: ['заморожені ягоди', 'ягідна суміш', 'mixed berries', 'frozen berries'],
  eggs: ['яйце', 'курячі яйця', 'egg'],
  cottage_cheese: ['домашній сир', 'творог', 'farmer cheese', 'quark'],
  yogurt: ['йогурт натуральний', 'грецький йогурт', 'йогурт без цукру', 'yoghurt', 'plain yogurt', 'greek yogurt'],
  buttermilk: ['маслянка', 'пахта', 'cultured buttermilk'],
  butter: ['масло вершкове', 'butter'],
  oil: ['соняшникова олія', 'олія рослинна', 'рафінована олія', 'sunflower oil', 'vegetable oil'],
  olive_oil: ['оливкова олія', 'олія оливкова', 'extra virgin', 'evoo'],
  buckwheat: ['гречана крупа', 'гречка ядриця', 'buckwheat groats'],
  oats: ['вівсянка', 'геркулес', 'вівсяні пластівці', 'oatmeal', 'rolled oats'],
  pasta: ['спагеті', 'пенне', 'паста', 'spaghetti', 'penne', 'macaroni'],
  flour: ['пшеничне борошно', 'мука', 'all purpose flour', 'plain flour'],
  chickpeas: ['нут', 'турецький горох', 'garbanzo', 'chick peas'],
  kidney_beans: ['червона квасоля', 'red beans'],
  corn_starch: ['кукурудзяний крохмаль', 'cornflour thickener', 'maize starch'],
  baking_powder: ['розпушувач тіста', 'пекарський порошок', 'baking powder'],
  soda: ['харчова сода', 'bicarbonate of soda', 'baking soda'],
  tahini: ['тахіна', 'кунжутна паста', 'sesame paste'],
};

const byId = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, item]));
const matchText = (text: string) => normalizeRecipeSearch(text).replaceAll(/[^\p{L}\p{N}']+/gu, ' ').trim();
const searchFields = new Map(HOME_PANTRY_ITEMS.map((item) => [item.id, [item.label, localizePantryItem(item, 'en').label,
  item.id, ...(synonyms[item.id] ?? [])].map(matchText)]));

export function searchPantryItems(query: string, items: readonly HomePantryItem[] = HOME_PANTRY_ITEMS) {
  const terms = matchText(query).split(' ').filter(Boolean);
  return items.filter((item) => searchFields.get(item.id)?.some((field) => terms.every((word) => field.includes(word))));
}

export function groupPantryItems(items: readonly HomePantryItem[], language: AppLanguage) {
  const groups = new Map<string, HomePantryItem[]>();
  for (const item of items) {
    const group = groups.get(item.category) ?? [];
    group.push(localizePantryItem(item, language));
    groups.set(item.category, group);
  }
  return HOME_PANTRY_CATEGORIES.flatMap((category) => {
    const group = groups.get(category.id);
    return group ? [{ ...localizePantryCategory(category, language), items: group.sort((a, b) => a.label.localeCompare(b.label, language)) }] : [];
  });
}

export function getPantryAddSuggestions(pantry: object, recentIds: readonly string[]) {
  const available = (id: string) => byId.has(id) && !Object.hasOwn(pantry, id);
  const recent = [...new Set(recentIds)].filter(available).slice(0, 6);
  const common = [...new Set(commonIds)].filter((id) => available(id) && !recent.includes(id)).slice(0, 24);
  const shown = new Set([...recent, ...common]);
  return {
    recent: recent.map((id) => byId.get(id)!),
    common: common.map((id) => byId.get(id)!),
    remaining: HOME_PANTRY_ITEMS.filter(({ id }) => available(id) && !shown.has(id)),
  };
}
