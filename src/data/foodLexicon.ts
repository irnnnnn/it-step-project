// Curated knowledge for food-text recognition. Ingredient names and synonyms come from
// ingredients.json; this file only adds what the catalog cannot express:
//  * generic words that mean a group of catalog products («курка», «сир», «гриби»);
//  * categories that are excluded through an allergen group («риба», «морепродукти», «молочне»);
//  * irregular Ukrainian forms and informal/Russian aliases;
//  * forms that must never be recognised because they are ordinary words («сира» = raw).
import type { AllergenId, DislikedFoodId } from '@/src/types/supermarket';
import type { BaseIngredient } from '@/src/data/ingredients';

export interface CuratedFoodConcept {
  key: string;
  label: { uk: string; en: string };
  /** Names expanded with the word-form generator (nominative, `|`-separated). */
  names?: string;
  /** Literal forms used as-is (irregular or Russian/informal). */
  exact?: string;
  /** Products meant when the user wants this concept; the first id is the main one. */
  ids?: readonly string[];
  select?: (ingredient: BaseIngredient) => boolean;
  /** Broader set removed when the user excludes the concept (defaults to the wanted ids). */
  excludeIds?: readonly string[];
  /** A category exclusion is enforced through this allergen group (e.g. «без риби»). */
  allergen?: AllergenId;
  /** Profile dislike that corresponds to excluding this concept. */
  dislike?: DislikedFoodId;
  /** Category concepts are broad (vegetables, meat); they never become required ingredients. */
  category?: boolean;
}

const fishAllergen = (item: BaseIngredient) => Boolean(item.allergens?.includes('fish'));
const shellfishAllergen = (item: BaseIngredient) => Boolean(item.allergens?.includes('shellfish'));
const chickenMeat = ['chicken_fillet', 'chicken_thigh', 'chicken_thigh_fillet', 'whole_chicken'];

export const CURATED_FOOD_CONCEPTS: readonly CuratedFoodConcept[] = [
  { key: 'chicken', label: { uk: 'курка', en: 'chicken' }, names: 'курка|курочка|курятина|chicken',
    exact: 'курей|курица|курицы|курицу|курицей|курице|курочку|курятины',
    ids: chickenMeat,
    excludeIds: [...chickenMeat, 'chicken_mince', 'chicken_liver', 'chicken_hearts', 'chicken_gizzards', 'smoked_chicken_ham', 'chicken_stock'] },
  { key: 'cheese', label: { uk: 'сир', en: 'cheese' }, names: 'cheese',
    // «сира», «сирі», «сире» are omitted on purpose: they also mean "raw".
    exact: 'сир|сиру|сиром|сири|сирів|сирам|сирами|сирах|сирок|сирку|сирком|сыр|сыра|сыром',
    ids: ['hard_cheese', 'cottage_cheese', 'brynza', 'feta', 'gruyere', 'mozzarella', 'parmesan', 'pecorino', 'suluguni',
      'fresh_white_cheese', 'white_brined_cheese', 'cream_cheese', 'ricotta', 'mascarpone', 'camembert', 'cheddar', 'blue_cheese', 'processed_cheese'] },
  { key: 'mushrooms', label: { uk: 'гриби', en: 'mushrooms' }, names: 'гриби|грибочки|mushroom',
    exact: 'грибы|грибов|грибами|грибах',
    ids: ['mushrooms', 'oyster_mushrooms', 'portobello', 'wild_mushrooms', 'porcini', 'shiitake', 'dried_shiitake'], dislike: 'mushrooms' },
  { key: 'fish', label: { uk: 'риба', en: 'fish' }, names: 'риба|рибка|fish', exact: 'рыба|рыбы|рыбу|рыбой|рыбе',
    select: (item) => item.category === 'meat' && fishAllergen(item), allergen: 'fish', category: true },
  { key: 'seafood', label: { uk: 'морепродукти', en: 'seafood' }, names: 'морепродукти|морепродукт|seafood|shellfish',
    exact: 'морепродуктов|морепродукты', select: (item) => item.category === 'meat' && shellfishAllergen(item), allergen: 'shellfish', category: true },
  { key: 'meat', label: { uk: 'м’ясо', en: 'meat' }, names: "м'ясо|meat", exact: 'мясо|мяса|мясом',
    select: (item) => item.category === 'meat' && !fishAllergen(item) && !shellfishAllergen(item),
    excludeIds: undefined, category: true },
  { key: 'dairy', label: { uk: 'молочні продукти', en: 'dairy' },
    names: 'молочні продукти|молочка|молочне|молочні|dairy|dairy products',
    exact: 'молочного|молочних|молочным|молочных продуктов|молочки|молочку', allergen: 'dairy', category: true,
    select: (item) => Boolean(item.allergens?.includes('dairy')) },
  { key: 'lactose', label: { uk: 'лактоза', en: 'lactose' }, names: 'лактоза|lactose', allergen: 'dairy', category: true },
  { key: 'gluten', label: { uk: 'глютен', en: 'gluten' }, names: 'глютен|клейковина|gluten', exact: 'глютену|глютеном', allergen: 'gluten', category: true },
  { key: 'nuts', label: { uk: 'горіхи', en: 'nuts' }, names: 'горіхи|горіх|nuts|tree nuts', exact: 'орехи|орехов',
    select: (item) => Boolean(item.allergens?.includes('tree_nuts')), allergen: 'tree_nuts', category: true },
  { key: 'soy', label: { uk: 'соя', en: 'soy' }, names: 'соя|soy|soya', select: (item) => Boolean(item.allergens?.includes('soy')),
    allergen: 'soy', category: true },
  { key: 'milk', label: { uk: 'молоко', en: 'milk' }, names: 'молоко|milk', exact: 'молока|молоком',
    ids: ['milk', 'goat_milk', 'lactose_free_milk', 'milk_powder', 'condensed_milk', 'evaporated_milk'] },
  { key: 'eggs', label: { uk: 'яйця', en: 'eggs' }, names: 'яйця|яйце|яєчко|egg', exact: 'яєць|яєчка|яєчок|яйца|яиц|яйцами',
    ids: ['eggs', 'quail_eggs', 'egg_yolks', 'egg_whites'] },
  // «масло» is butter; it does not mean every oil or fat.
  { key: 'butter', label: { uk: 'вершкове масло', en: 'butter' }, names: 'масло|маслечко', ids: ['butter'] },
  { key: 'oils', label: { uk: 'олія', en: 'oil' }, names: 'олія|oil',
    ids: ['oil', 'olive_oil', 'rapeseed_oil', 'flaxseed_oil', 'coconut_oil', 'sesame_oil'] },
  { key: 'onion', label: { uk: 'цибуля', en: 'onion' }, names: 'цибуля|цибулина|onion',
    exact: 'лук|лука|луком|луку|репчатый лук', ids: ['onion'], excludeIds: ['onion', 'red_onion', 'shallot', 'dried_onion'], dislike: 'onion' },
  { key: 'garlic', label: { uk: 'часник', en: 'garlic' }, names: 'часник|часничок|garlic', exact: 'чеснок|чеснока|чесноком',
    ids: ['garlic'], excludeIds: ['garlic', 'dried_garlic'], dislike: 'garlic' },
  { key: 'potato', label: { uk: 'картопля', en: 'potatoes' }, names: 'картопля|картоплина|бульба|бараболя|potato',
    exact: 'картошка|картошки|картошку|картошкой|картофель|картофеля|картофелем', ids: ['potato'] },
  { key: 'chicken_thigh', label: { uk: 'курячі стегна', en: 'chicken thighs' },
    names: 'куряче стегно|курячі стегна|стегно|стегна|гомілка|курячі гомілки|chicken thigh|drumstick',
    exact: 'стегон|курячих стегон|куриные бедра|куриных бедер|куриное бедро|бедро|бедра|бедер|голень|голени', ids: ['chicken_thigh'] },
  { key: 'chicken_fillet', label: { uk: 'куряче філе', en: 'chicken fillet' }, names: 'куряче філе|куряча грудка|грудка',
    exact: 'куриное филе|куриного филе|куриная грудка', ids: ['chicken_fillet'] },
  { key: 'carrot', label: { uk: 'морква', en: 'carrots' }, names: 'морква|морквина|морквинка', exact: 'морковь|моркови|морковку|морковки|морковкой', ids: ['carrot'] },
  { key: 'sour_cream', label: { uk: 'сметана', en: 'sour cream' }, names: 'сметана', exact: 'сметаны|сметаной|сметанному соусі|сметанному соусе', ids: ['sour_cream'] },
  { key: 'apples', label: { uk: 'яблука', en: 'apples' }, names: 'яблуко|яблучко', exact: 'яблок|яблока', ids: ['apples'] },
  { key: 'tomato', label: { uk: 'помідори', en: 'tomatoes' }, names: 'помідор|помідори|помідорчики|томат|томати|tomato',
    exact: 'помидоры|помидоров|помидор', ids: ['tomato', 'cherry_tomatoes', 'tinned_tomatoes'] },
  { key: 'cabbage', label: { uk: 'капуста', en: 'cabbage' }, names: 'капуста', exact: 'капусты', ids: ['cabbage'] },
  { key: 'dill', label: { uk: 'кріп', en: 'dill' }, names: 'кріп|кропик', exact: 'укроп|укропа|укропом', ids: ['dill'] },
  { key: 'beetroot', label: { uk: 'буряк', en: 'beetroot' }, names: 'буряк|бурячок|beet|beetroot', exact: 'свекла|свеклы|свеклой', ids: ['beetroot'], dislike: 'beetroot' },
  { key: 'buckwheat', label: { uk: 'гречка', en: 'buckwheat' }, names: 'гречка|гречана крупа', exact: 'гречку|гречки|гречкой|гречневая крупа', ids: ['buckwheat'] },
  { key: 'zucchini', label: { uk: 'кабачок', en: 'zucchini' }, names: 'кабачок|цукіні', exact: 'кабачки|кабачков|кабачками', ids: ['zucchini'], dislike: 'zucchini' },
  { key: 'pepper', label: { uk: 'солодкий перець', en: 'sweet pepper' }, names: 'перець|болгарський перець|солодкий перець|bell pepper', ids: ['pepper'], dislike: 'bell_pepper' },
  { key: 'pork', label: { uk: 'свинина', en: 'pork' }, names: 'свинина|pork', exact: 'свинины|свининой',
    ids: ['pork', 'pork_loin', 'pork_shoulder', 'pork_tenderloin', 'pork_belly', 'pork_ribs', 'pork_mince', 'pork_knuckle', 'smoked_ribs'] },
  { key: 'beef', label: { uk: 'яловичина', en: 'beef' }, names: 'яловичина|beef', exact: 'говядина|говядины|говядиной',
    ids: ['beef', 'beef_mince', 'veal'] },
  { key: 'lentils', label: { uk: 'сочевиця', en: 'lentils' }, names: 'сочевиця|lentil', ids: ['lentils', 'red_lentils', 'green_lentils'] },
  { key: 'cream', label: { uk: 'вершки', en: 'cream' }, names: 'вершки|cream', ids: ['cream', 'light_cream', 'whipping_cream'] },
  { key: 'bacon', label: { uk: 'бекон', en: 'bacon' }, names: 'бекон|bacon', ids: ['bacon', 'smoked_bacon', 'bacon_salo'] },
  { key: 'vegetables', label: { uk: 'овочі', en: 'vegetables' }, names: 'овочі|овоч|vegetable|veggie|veggies',
    exact: 'овощи|овощей|овощами', select: (item) => item.category === 'vegetables', category: true },
  { key: 'fruits', label: { uk: 'фрукти', en: 'fruit' }, names: 'фрукти|фрукт|fruit', select: (item) => item.category === 'fruits', category: true },
  { key: 'greens', label: { uk: 'зелень', en: 'herbs' }, names: 'зелень', ids: ['dill', 'parsley', 'herbs', 'cilantro', 'basil', 'spring_onion'] },
  { key: 'liver', label: { uk: 'печінка', en: 'liver' }, names: 'печінка|liver', ids: ['chicken_liver', 'beef_liver', 'pork_liver'], dislike: 'liver' },
  { key: 'salo', label: { uk: 'сало', en: 'salo' }, names: 'сало', ids: ['salted_salo', 'bacon_salo', 'smoked_pork_fat'],
    excludeIds: ['salted_salo', 'bacon_salo', 'smoked_pork_fat', 'lard'], dislike: 'pork_fat' },
  { key: 'chilli', label: { uk: 'гострий перець', en: 'chilli' }, names: 'гострий перець|чилі|chilli|chili',
    ids: ['chilli'], excludeIds: ['chilli', 'dried_chilli', 'chilli_flakes', 'chilli_sauce'], dislike: 'chili' },
  { key: 'peanuts', label: { uk: 'арахіс', en: 'peanuts' }, names: 'арахіс|peanut', ids: ['peanuts'], excludeIds: ['peanuts', 'peanut_butter'] },
  { key: 'sesame', label: { uk: 'кунжут', en: 'sesame' }, names: 'кунжут|sesame', ids: ['sesame'], excludeIds: ['sesame', 'sesame_oil', 'tahini'] },
  { key: 'mustard', label: { uk: 'гірчиця', en: 'mustard' }, names: 'гірчиця|mustard', ids: ['mustard'], excludeIds: ['mustard', 'dijon_mustard', 'mustard_seed'] },
  { key: 'celery', label: { uk: 'селера', en: 'celery' }, names: 'селера', ids: ['celery'], excludeIds: ['celery', 'celeriac', 'celery_leaf'] },
  { key: 'rice', label: { uk: 'рис', en: 'rice' }, names: 'рис|rice', exact: 'рисом|рису',
    ids: ['rice', 'long_grain_rice', 'short_grain_rice', 'basmati_rice', 'jasmine_rice', 'carnaroli_rice', 'brown_rice'] },
];

/** Irregular forms of catalog words that the generator does not produce. */
export const IRREGULAR_FORMS: Readonly<Record<string, string>> = {
  'яйце': 'яєць', 'яйця': 'яєць', 'стегно': 'стегон', 'стегна': 'стегон', 'вишні': 'вишень', 'черешні': 'черешень',
  'ягоди': 'ягід', 'сіль': 'солі|сіллю', 'цукор': 'цукру|цукром', 'оцет': 'оцту|оцтом', 'корінь': 'кореня|коренем|коренів',
  'щавель': 'щавлю|щавлем', 'овес': 'вівса|вівсом', 'горох': 'гороху|горохом', 'зерна': 'зерен', 'насіння': 'насінням',
  'листя': 'листям|листі', 'боби': 'бобів', 'вершки': 'вершків|вершками', 'кріп': 'кропу|кропом', 'хрін': 'хрону|хроном',
};

/**
 * Generated forms that are ordinary words in requests and must not be read as products.
 * Checked against real collisions in tests/foodLexicon.test.mjs.
 */
export const BLOCKED_FORMS = new Set([
  'сира', 'сирі', 'сире', 'сирий', 'сирим', 'сирих', 'сирою', 'сирого', 'сирому', 'свіжа', 'свіжі',
  'так', 'там', 'тут', 'час', 'чай', 'щось', 'суп', 'супу', 'страва', 'страви', 'рецепт', 'вечеря', 'обід', 'обіду', 'сніданок',
  'мене', 'мені', 'ними', 'нами', 'вами', 'може', 'можна', 'треба', 'хочу', 'маю', 'буде', 'дуже', 'лише', 'тільки', 'або', 'але',
  'для', 'без', 'при', 'про', 'між', 'над', 'під', 'ще', 'та', 'то', 'те', 'ті', 'той', 'цей', 'ця', 'ці', 'як', 'що', 'де', 'хто',
  'and', 'or', 'with', 'without', 'the', 'for', 'to', 'in', 'on', 'of', 'no', 'not', 'some', 'dish', 'dishes', 'meal', 'meals',
  'recipe', 'recipes', 'free', 'savory', 'savoury', 'cook', 'make', 'want', 'have', 'pot', 'pan', 'pans', 'sauce', 'sauces', 'powder', 'paste', 'drink',
  'leaves', 'seed', 'seeds', 'flakes', 'mix', 'stock', 'juice', 'jam', 'syrup', 'water', 'ground', 'dried', 'fresh', 'frozen', 'canned',
]);

/** Words that never start a product name on their own (descriptors inside catalog labels). */
export const DESCRIPTOR_WORDS = new Set(['вид', 'не', 'уточнено', 'або', 'й', 'і', 'та', 'з', 'із', 'у', 'в', 'для', 'unspecified', 'or', 'and', 'with', 'of', 'in', 'for']);
