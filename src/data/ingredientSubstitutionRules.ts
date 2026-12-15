import type { RecipeNutrition, RecipeUnit } from '@/src/types/navigation';
import type { AllergenId, DietStyleId, DislikedFoodId } from '@/src/types/supermarket';

type Bilingual = { uk: string; en: string };
type TextPatch = [find: string | RegExp, replace: string];

export type SubstitutionCategory = 'dairy' | 'meat' | 'vegetables' | 'grains' | 'pasta' | 'flour' | 'fats' | 'spices' | 'sauces' | 'baking';

/**
 * A one-way, curated replacement. `recipeIds` is the context whitelist: a rule is offered only in recipes where the
 * original ingredient's culinary role was checked against `context`. A rule from A to B never implies B to A.
 * `ratio` applies only within the same unit; no rule converts between grams, millilitres and pieces.
 */
export interface IngredientSubstitutionRule {
  id: string;
  category: SubstitutionCategory;
  from: string;
  to: string;
  units: readonly RecipeUnit[];
  recipeIds: readonly string[];
  ratio: number;
  /** Culinary role of the original ingredient in which the replacement was checked. */
  context: Bilingual;
  /** Roles in which this replacement is deliberately not offered. */
  notFor: Bilingual;
  /** A required change to the cooking method, shown before confirmation. */
  method?: Bilingual;
  /** Food-safety or allergy notice shown with the replacement. */
  safety?: Bilingual;
  name: Bilingual;
  ingredientNote?: Bilingual;
  instructions: Bilingual;
  effect: Bilingual;
  source: string;
  allergens: readonly AllergenId[];
  excludedDiets: readonly DietStyleId[];
  dislikes: readonly DislikedFoodId[];
  nutrition?: { from: RecipeNutrition; to: RecipeNutrition } | 'same';
  patches?: Record<string, { uk: TextPatch[]; en: TextPatch[] }>;
}

export const ingredientSubstitutionRules: readonly IngredientSubstitutionRule[] = [
  {
    id: 'plain-greek-yogurt', category: 'dairy', from: 'sour_cream', to: 'yogurt', units: ['g'],
    context: { uk: 'Сметана для подачі або холодної заправки.', en: 'Sour cream for serving or a cold dressing.' },
    notFor: { uk: 'Гарячі соуси й тушкування: йогурт може згорнутися. Випічка.', en: 'Hot sauces and braises, where yogurt may curdle. Baking.' },
    recipeIds: ['ukrainian-borscht', 'beetroot-garlic-salad', 'zucchini-fritters'], ratio: 1,
    name: { uk: 'Густий натуральний грецький йогурт', en: 'Thick plain Greek yogurt' },
    ingredientNote: { uk: 'без цукру, близько 5% жирності', en: 'unsweetened, about 5% fat' },
    instructions: { uk: 'Візьміть несолодкий густий грецький йогурт, орієнтовно 5% жирності. Додавайте під час подачі або в холодну заправку.',
      en: 'Use thick, unsweetened Greek yogurt with about 5% fat. Add it when serving or mix it into a cold dressing.' },
    effect: { uk: 'Заправка залишиться кремовою. Смак буде трохи кислішим і менш вершковим.',
      en: 'The dressing stays creamy, with a slightly tangier, less rich taste.' },
    source: 'https://www.usdairy.com/news-articles/how-to-substitute-greek-yogurt-into-recipes', allergens: ['dairy'],
    excludedDiets: ['vegan', 'fasting'], dislikes: [],
    // USDA FoodData Central, cultured sour cream (171257) and whole-milk Greek yogurt (171304), per 100 g.
    nutrition: { from: { kcal: 198, proteinG: 2.44, fatG: 19.35, carbsG: 4.63 }, to: { kcal: 97, proteinG: 9, fatG: 5, carbsG: 3.98 } },
    patches: {
      'ukrainian-borscht': { uk: [['зі сметаною', 'з натуральним грецьким йогуртом']], en: [['with sour cream', 'with plain Greek yogurt']] },
      'beetroot-garlic-salad': { uk: [['сметану', 'натуральний грецький йогурт']], en: [['sour cream', 'plain Greek yogurt']] },
      'zucchini-fritters': { uk: [['сметану', 'натуральний грецький йогурт']], en: [['the sour cream', 'plain Greek yogurt']] },
    },
  },
  {
    id: 'canned-tomatoes', category: 'vegetables', from: 'tomato', to: 'tinned_tomatoes', units: ['g'],
    context: { uk: 'Помідори, які тушкують у соусі або рагу.', en: 'Tomatoes simmered into a sauce or stew.' },
    notFor: { uk: 'Свіжі салати, бутерброди та подача сирими.', en: 'Fresh salads, sandwiches and serving raw.' },
    recipeIds: ['vegetable-ragout', 'tomato-basil-pasta', 'shakshuka-skillet'], ratio: 1,
    name: { uk: 'Консервовані томати у власному соку', en: 'Canned tomatoes in their own juice' },
    ingredientNote: { uk: 'без доданої солі', en: 'no salt added' },
    instructions: { uk: 'Візьміть томати без доданої солі. Розімніть томати й додайте їх із соком. Тушкуйте без кришки до потрібної густоти.',
      en: 'Use no-salt-added tomatoes. Crush them and add them with their juice. Simmer uncovered until the sauce is thick enough.' },
    effect: { uk: 'Смак томатів буде насиченішим, а шматочки м’якшими. Соусу може знадобитися трохи більше часу, щоб загуснути.',
      en: 'The flavor is more concentrated and the pieces are softer. The sauce may take a little longer to thicken.' },
    source: 'https://www.theguardian.com/lifeandstyle/wordofmouth/2016/mar/03/how-to-make-the-perfect-shakshuka',
    allergens: [], excludedDiets: [], dislikes: [],
    // USDA FoodData Central, raw tomatoes (170457) and canned without salt (170138), per 100 g.
    nutrition: { from: { kcal: 18, proteinG: 0.88, fatG: 0.2, carbsG: 3.89 }, to: { kcal: 16, proteinG: 0.79, fatG: 0.25, carbsG: 3.47 } },
    patches: {
      'vegetable-ragout': {
        uk: [['Кабачок, перець і помідори наріжте кубиками та тримайте окремо.', 'Кабачок і перець наріжте кубиками та тримайте окремо. Консервовані томати розімніть.'],
          ['Додайте кабачок і помідори.', 'Додайте кабачок і розім’яті томати із соком.']],
        en: [['Dice the zucchini, peppers and tomatoes and keep them separate.', 'Dice the zucchini and peppers and keep them separate. Crush the canned tomatoes.'],
          ['Add zucchini and tomatoes.', 'Add the zucchini and the crushed canned tomatoes with their juice.']],
      },
      'tomato-basil-pasta': {
        uk: [['Наріжте помідори кубиками', 'Розімніть консервовані томати'], ['Додайте помідори', 'Додайте розім’яті томати із соком']],
        en: [['Dice the tomatoes', 'Crush the canned tomatoes'], ['Add the tomatoes', 'Add the crushed tomatoes and their juice']],
      },
      'shakshuka-skillet': {
        uk: [['Подрібніть цибулю, перець, помідори й часник.', 'Подрібніть цибулю, перець і часник. Розімніть консервовані томати.'],
          ['Додайте помідори та сіль.', 'Додайте розім’яті томати із соком та сіль.']],
        en: [['Chop the onion, pepper, tomatoes and garlic.', 'Chop the onion, pepper and garlic. Crush the canned tomatoes.'],
          ['Add tomatoes and salt.', 'Add the crushed tomatoes with their juice and the salt.']],
      },
    },
  },
  {
    id: 'fresh-parsley', category: 'vegetables', from: 'dill', to: 'parsley', units: ['g'],
    context: { uk: 'Свіжа зелень, яку додають наприкінці або під час подачі.', en: 'Fresh herbs added at the end or when serving.' },
    notFor: { uk: 'Соління й маринади, де кріп дає основний аромат.', en: 'Pickles and brines where dill is the main flavor.' },
    recipeIds: ['baked-hake-lemon', 'cabbage-carrot-salad', 'ukrainian-borscht', 'green-borscht-sorrel'], ratio: 1,
    name: { uk: 'Свіжа петрушка', en: 'Fresh parsley' },
    instructions: { uk: 'Дрібно наріжте свіже листя й додайте наприкінці приготування або перед подачею.',
      en: 'Finely chop the fresh leaves and add them near the end of cooking or just before serving.' },
    effect: { uk: 'Зелень залишиться свіжою та м’якою. Петрушка додає трав’янистий, трохи перцевий смак.',
      en: 'The herbs stay fresh and tender. Parsley gives a grassy, slightly peppery flavor.' },
    source: 'https://edis.ifas.ufl.edu/publication/FS225', allergens: [], excludedDiets: [], dislikes: [],
    // USDA FoodData Central, fresh dill (172233) and fresh parsley (170416), per 100 g.
    nutrition: { from: { kcal: 43, proteinG: 3.46, fatG: 1.12, carbsG: 7.02 }, to: { kcal: 36, proteinG: 2.97, fatG: 0.79, carbsG: 6.33 } },
    patches: {
      'baked-hake-lemon': { uk: [['кропом', 'петрушкою']], en: [['with dill', 'with parsley']] },
      'cabbage-carrot-salad': { uk: [[/кріп/gu, 'петрушку']], en: [[/\bdill\b/gu, 'parsley']] },
      'ukrainian-borscht': { uk: [['та кріп', 'та петрушку']], en: [['and dill', 'and parsley']] },
      'green-borscht-sorrel': { uk: [['кріп', 'петрушку']], en: [['the dill', 'the parsley']] },
    },
  },
  {
    id: 'refined-sunflower-oil', category: 'fats', from: 'olive_oil', to: 'oil', units: ['tsp', 'tbsp', 'ml'],
    context: { uk: 'Олія для смаження, запікання, тіста або заправки.', en: 'Oil for frying, roasting, dough or dressing.' },
    notFor: { uk: 'Страви, де оливкова олія є основним смаком і її не готують.', en: 'Dishes where uncooked olive oil is the main flavor.' },
    recipeIds: ['herb-chicken-veggies', 'baked-hake-lemon', 'shakshuka-skillet', 'tomato-basil-pasta', 'ratatouille',
      'tortilla-espanola', 'bacalhau-a-bras', 'moros-y-cristianos', 'spanakopita', 'gemista', 'arroz-con-pollo-cubano', 'grilled-beef-lemon-parsley', 'salmon-chickpea-cucumber-salad',
      'three-bean-and-red-onion-salad', 'warm-carrot-bean-mustard-salad', 'tomato-basil-sheet-focaccia',
      'carrot-walnut-olive-oil-loaf', 'roast-beet-carrot-leftover-toast'], ratio: 1,
    name: { uk: 'Рафінована соняшникова олія', en: 'Refined sunflower oil' },
    instructions: { uk: 'Відміряйте стільки ж рафінованої олії й використайте її на тих самих етапах.',
      en: 'Measure the same volume of refined oil and use it in the same steps.' },
    effect: { uk: 'Смак стане нейтральнішим. Олія так само змащує продукти, тому консистенція майже не зміниться.',
      en: 'The flavor becomes more neutral. It coats the ingredients the same way, so the texture changes very little.' },
    source: 'https://extension.illinois.edu/blogs/simply-nutritious-quick-and-delicious/2017-03-29-are-oils-interchangeable',
    allergens: [], excludedDiets: [], dislikes: [], nutrition: 'same',
    patches: { '*': { uk: [[/оливкової олії/gu, 'соняшникової олії'], [/оливковою олією/gu, 'соняшниковою олією'],
      [/оливкову олію/gu, 'соняшникову олію'], [/оливковій олії/gu, 'соняшниковій олії']], en: [[/\bolive oil\b/gu, 'sunflower oil']] } },
  },

  {
    id: 'lactose-free-milk', category: 'dairy', from: 'milk', to: 'lactose_free_milk', units: ['ml'],
    recipeIds: ['oatmeal-banana-berries', 'cheese-omelette-herbs', 'beef-goulash-puree', 'banana-berry-smoothie', 'banosh-brynza', 'croquetas-de-jamon', 'langos', 'shepherds-pie', 'pastel-de-nata', 'kanelbullar', 'stamppot', 'poffertjes', 'quiche-lorraine', 'frikadeller', 'cachapas', 'llapingachos', 'appelkaka', 'risalamande', 'colcannon', 'belgian-waffles', 'cauliflower-potato-cream-soup', 'pumpkin-millet-milk-porridge', 'apple-milk-rice-porridge', 'cinnamon-apple-stovetop-oats', 'cherry-semolina-porridge', 'mashed-potatoes-fried-onion', 'potato-leek-frittata', 'pork-beef-meatloaf', 'beef-onion-breaded-cutlets', 'hake-dill-fishcakes', 'green-bean-pasta-bake', 'mushroom-cheese-rice-bake', 'baked-fluffy-omelette', 'buckwheat-pancakes-with-curds', 'nalysnyky-cottage-cheese', 'mushroom-filled-crepes', 'yeasted-raisin-fritters', 'banana-oat-pancakes', 'buckwheat-waffles-yogurt', 'apple-cinnamon-overnight-oats', 'warm-apple-semolina', 'cherry-milk-rice-porridge', 'banana-oatmeal-breakfast-bake', 'french-toast-sauteed-apples', 'garlic-pampushky', 'cabbage-oven-pirozhky', 'open-apple-yeast-buns', 'mushroom-oven-pirozhky', 'braided-raisin-milk-bread', 'makivnyk-poppy-roll', 'millet-pear-walnut-porridge', 'yeasted-buckwheat-pancakes', 'cocoa-banana-cornmeal', 'pea-dill-scrambled-eggs', 'carrot-apricot-rice-porridge', 'raspberry-stuffed-french-toast', 'pear-semolina-crepes', 'sweetcorn-potato-chowder', 'chicken-crepe-noodle-broth', 'broccoli-cheese-soup', 'chicken-mushroom-pot-pie', 'milk-poached-chicken-leek', 'tuna-sweetcorn-omelette', 'cod-cauliflower-cheese-gratin', 'cod-potato-topped-fish-pie', 'egg-white-leek-frittata', 'savory-carrot-curd-terrine', 'white-bean-and-cabbage-pudding', 'egg-scallion-filled-yeast-buns', 'sesame-ring-kalach', 'potato-butter-dinner-rolls', 'apple-prune-clafoutis', 'steamed-banana-cinnamon-pudding', 'semolina-custard-tart-cherry', 'lemon-prune-walnut-rice-pudding', 'leftover-pasta-dill-muffins', 'dried-apple-cherry-bread-pudding', 'savory-stale-bread-tomato-bake', 'leftover-pumpkin-pasta-frittata', 'buckwheat-onion-knyshi', 'millet-curd-krupenyk', 'rye-apple-bread-pudding-cups', 'brussels-yeasted-waffles', 'cottage-cheese-waffles', 'ripe-banana-waffles', 'rolled-oat-yogurt-waffles', 'savory-cheese-scallion-waffles', 'cocoa-dark-chocolate-waffles'], ratio: 1,
    context: { uk: 'Молоко як рідина в каші, тісті, соусі, пюре або яєчній суміші.', en: 'Milk as the liquid in porridge, batter, dough, sauce, mash or an egg mixture.' },
    notFor: { uk: 'Домашні кисломолочні продукти на заквасці (скир, йогурт, сир): ферментація може пройти інакше.', en: 'Home-cultured dairy such as skyr, yogurt or curd cheese, where fermentation may behave differently.' },
    safety: { uk: 'Безлактозне молоко містить молочний білок. Воно не підходить при алергії на молоко.', en: 'Lactose-free milk still contains milk protein. It is not safe for a milk allergy.' },
    name: { uk: 'Безлактозне молоко', en: 'Lactose-free milk' },
    instructions: { uk: 'Відміряйте стільки ж безлактозного молока тієї самої жирності й використайте його на тих самих етапах.',
      en: 'Measure the same volume of lactose-free milk with the same fat content and use it in the same steps.' },
    effect: { uk: 'Смак трохи солодший. Випічка може рум’янитися швидше, тому стежте за кольором.', en: 'It tastes slightly sweeter. Baked goods may brown a little faster, so watch the color.' },
    source: 'https://www.massgeneral.org/children/nutrition/lactose-free-v-dairy-free-how-to-tell-the-difference',
    allergens: ['dairy'], excludedDiets: ['vegan', 'fasting'], dislikes: [],
  },
  {
    id: 'lactose-free-sour-cream', category: 'dairy', from: 'sour_cream', to: 'lactose_free_sour_cream', units: ['g'],
    recipeIds: ['ukrainian-borscht', 'breakfast-syrnyky', 'crispy-chicken-lavash', 'pasta-creamy-chicken', 'cottage-cheese-apple-bake', 'zucchini-fritters', 'beetroot-garlic-salad', 'banosh-brynza', 'green-borscht-sorrel', 'langos', 'summer-zucchini-potato-soup', 'baked-potatoes-cottage-cheese', 'potato-cucumber-egg-salad', 'chicken-sour-cream-dill', 'pork-medallions-mustard-cream', 'beef-mushroom-sour-cream', 'buckwheat-cabbage-casserole', 'beetroot-prune-walnut-salad', 'cucumber-radish-dill-salad', 'egg-spring-onion-salad', 'mustard-dill-devilled-eggs', 'rye-toast-curds-radish', 'cottage-cheese-dill-lavash', 'layered-honey-cake', 'cherry-sour-cream-tart', 'cheese-herb-savory-biscuits', 'yeasted-buckwheat-pancakes', 'beet-greens-potato-soup', 'spinach-leek-egg-soup', 'pork-pickle-sour-cream-strips', 'beef-barley-creamy-dill-meatballs', 'beet-sour-cream-beef-braise', 'roast-beef-pickle-rye-toast', 'herring-filled-eggs', 'sour-cream-leek-baked-cod', 'grilled-aubergine-zucchini-ribbons', 'potato-two-cucumber-salad', 'carrot-curd-rye-spread', 'cocoa-cottage-cheese-bars', 'pear-sour-cream-shortbread-tart', 'sour-cream-rye-korzhyky', 'ukrainian-smoked-pork-bean-bake', 'crispy-potato-waffles'], ratio: 1,
    context: { uk: 'Сметана для подачі, заправки, соусу, начинки або тіста.', en: 'Sour cream for serving, dressings, sauces, fillings or dough.' },
    notFor: { uk: 'Алергія на молочний білок.', en: 'A milk-protein allergy.' },
    safety: { uk: 'Безлактозна сметана містить молочний білок. Вона не підходить при алергії на молоко.', en: 'Lactose-free sour cream still contains milk protein. It is not safe for a milk allergy.' },
    name: { uk: 'Безлактозна сметана', en: 'Lactose-free sour cream' },
    ingredientNote: { uk: 'тієї самої жирності', en: 'same fat content' },
    instructions: { uk: 'Візьміть безлактозну сметану тієї самої жирності й додайте її на тих самих етапах. У гарячий соус вводьте її без кипіння.',
      en: 'Use lactose-free sour cream with the same fat content in the same steps. Stir it into hot sauces without boiling.' },
    effect: { uk: 'Смак і консистенція майже не змінюються. Сметана може бути трохи солодшою.', en: 'The taste and texture barely change. It may taste slightly sweeter.' },
    source: 'https://www.massgeneral.org/children/nutrition/lactose-free-v-dairy-free-how-to-tell-the-difference',
    allergens: ['dairy'], excludedDiets: ['vegan', 'fasting'], dislikes: [],
  },
  {
    id: 'turkey-breast-for-chicken', category: 'meat', from: 'chicken_fillet', to: 'turkey', units: ['g'],
    recipeIds: ['herb-chicken-veggies', 'roasted-chicken-potatoes', 'crispy-chicken-lavash', 'pasta-creamy-chicken', 'gong-bao-chicken', 'nasi-goreng', 'light-chicken-rice-soup', 'chicken-egg-batter-chops', 'chicken-sour-cream-dill', 'chicken-mushroom-skillet', 'oven-chicken-pepper-skewers', 'chicken-cabbage-carrot-stir-fry', 'chopped-chicken-zucchini-patties', 'chicken-roulades-carrot-spinach', 'chicken-apple-celery-salad', 'grilled-chicken-pickle-sandwich', 'chicken-crepe-noodle-broth', 'parchment-tomato-dill-chicken', 'cold-chicken-dill-noodle-salad', 'chicken-corn-pan-fritters', 'white-bean-tomato-chicken-stew', 'carrot-lentils-shredded-chicken', 'bacon-wrapped-chicken-roll', 'oat-crusted-chicken-strips', 'chicken-mushroom-pot-pie', 'milk-poached-chicken-leek', 'chicken-spinach-flaky-triangles', 'chicken-prune-walnut-layered-salad', 'chicken-corn-cucumber-yogurt-salad', 'leftover-chicken-carrot-rice-pies'], ratio: 1,
    context: { uk: 'Куряче філе, яке смажать, запікають, тушкують або варять до повної готовності.', en: 'Chicken breast that is fried, roasted, braised or poached until fully cooked.' },
    notFor: { uk: 'Цілі тушки, стегна з кісткою та страви з неповним прогріванням.', en: 'Whole birds, bone-in thighs and any dish that is not cooked through.' },
    safety: { uk: 'Готуйте індичку до 74 °C у найтовщій частині. Перевіряйте термометром.', en: 'Cook turkey to 74 °C (165 °F) in the thickest part. Check with a thermometer.' },
    name: { uk: 'Філе індички', en: 'Turkey breast fillet' },
    ingredientNote: { uk: 'грудка без шкіри й кісток', en: 'skinless, boneless breast' },
    instructions: { uk: 'Наріжте індичку шматками такої ж товщини, як курку в рецепті. Готуйте так само, доки центр досягне 74 °C.',
      en: 'Cut the turkey to the same thickness as the chicken in the recipe. Cook the same way until the center reaches 74 °C.' },
    effect: { uk: 'Смак подібний, м’ясо щільніше й може швидше пересохнути. Не передержуйте його на вогні.', en: 'The flavor is similar, the meat is denser and can dry out faster. Do not overcook it.' },
    method: { uk: 'Товсті шматки можуть готуватися на кілька хвилин довше. Орієнтуйтеся на температуру, а не на час.', en: 'Thick pieces may need a few more minutes. Go by temperature, not by time.' },
    source: 'https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/safe-temperature-chart',
    allergens: [], excludedDiets: ['vegan', 'vegetarian', 'fasting'], dislikes: [],
  },
  {
    id: 'beef-mince-for-pork-mince', category: 'meat', from: 'pork_mince', to: 'beef_mince', units: ['g'],
    recipeIds: ['koettbullar', 'frikadeller', 'cepelinai', 'pork-beef-meatloaf', 'pork-patties-apple-slaw', 'pork-sauerkraut-hand-pies',
      'pork-rice-cabbage-layered-bake'], ratio: 1,
    context: { uk: 'Свинячий фарш у котлетах, фрикадельках, м’ясному хлібі або начинці, яку готують до повної готовності.',
      en: 'Minced pork in patties, meatballs, meatloaf or a filling that is cooked through.' },
    notFor: { uk: 'Страви, де жир свинини потрібен для соковитості без іншого жиру, та сирі або недосмажені страви.',
      en: 'Dishes that rely on pork fat for juiciness without any other fat, and raw or rare dishes.' },
    safety: { uk: 'Готуйте яловичий фарш до 71 °C у центрі.', en: 'Cook minced beef to 71 °C (160 °F) in the center.' },
    name: { uk: 'Яловичий фарш', en: 'Minced beef' },
    instructions: { uk: 'Візьміть стільки ж яловичого фаршу. Перемішуйте його так само, але не ущільнюйте масу надто сильно.',
      en: 'Use the same weight of minced beef. Mix it the same way, but do not pack it too tightly.' },
    effect: { uk: 'Смак стане яловичим, а котлети чи фрикадельки — трохи щільнішими й сухішими.', en: 'The flavor turns beefy, and patties or meatballs become slightly firmer and drier.' },
    source: 'https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/safe-temperature-chart',
    allergens: [], excludedDiets: ['vegan', 'vegetarian', 'fasting'], dislikes: [],
  },
  {
    id: 'onion-for-leek', category: 'vegetables', from: 'leek', to: 'onion', units: ['g'],
    recipeIds: ['spinach-leek-egg-soup', 'chicken-leek-barley-bake', 'sour-cream-leek-baked-cod', 'egg-white-leek-frittata',
      'potato-leek-frittata', 'creamy-leek-potato-soup'], ratio: 1,
    context: { uk: 'Порей, який повільно припускають як ароматичну основу супу, запіканки чи фритати.', en: 'Leek softened slowly as the aromatic base of a soup, bake or frittata.' },
    notFor: { uk: 'Сирий порей, намазки та страви, де порей є основним овочем.', en: 'Raw leek, spreads and dishes where leek is the main vegetable.' },
    name: { uk: 'Ріпчаста цибуля', en: 'Yellow onion' },
    instructions: { uk: 'Тонко наріжте цибулю й припускайте її на слабкому вогні довше, ніж порей, доки вона стане м’якою та прозорою.',
      en: 'Slice the onion thinly and soften it over low heat longer than leek, until soft and translucent.' },
    effect: { uk: 'Смак різкіший і менш ніжний, текстура м’якша. Колір страви буде світлішим, без зелених шматочків.', en: 'The flavor is sharper and less delicate. The dish is paler, without green pieces.' },
    method: { uk: 'Припускайте цибулю на 3–5 хвилин довше, ніж порей, щоб пом’якшити її смак.', en: 'Cook the onion 3–5 minutes longer than the leek to mellow it.' },
    source: 'https://urbanfarmie.com/substitute-for-leeks/',
    allergens: [], excludedDiets: [], dislikes: ['onion'],
  },
  {
    id: 'long-grain-rice', category: 'grains', from: 'rice', to: 'long_grain_rice', units: ['g'],
    recipeIds: ['light-chicken-rice-soup', 'lemon-parsley-pea-rice', 'cabbage-carrot-rice-pilaf', 'baked-pumpkin-rice-pilaf',
      'beef-pepper-rice-stir-fry', 'tuna-rice-cucumber-salad', 'yassa-poulet', 'gallo-pinto', 'nasi-goreng', 'yangzhou-fried-rice',
      'arroz-con-pollo-cubano', 'adobo', 'lomo-saltado'], ratio: 1,
    context: { uk: 'Розсипчастий рис для гарніру, плову, супу або смаженого рису.', en: 'Separate-grain rice for a side, pilaf, soup or fried rice.' },
    notFor: { uk: 'Різотто, молочні каші, пудинги, суші, тефтелі й начинки, де потрібен клейкий круглий рис.', en: 'Risotto, milk porridge, puddings, sushi, meatballs and fillings that need sticky short-grain rice.' },
    name: { uk: 'Довгозернистий рис', en: 'Long-grain rice' },
    instructions: { uk: 'Промийте рис до прозорої води. Готуйте за часом і кількістю води з упаковки, а потім дайте постояти під кришкою.',
      en: 'Rinse until the water runs clear. Use the water and time on the package, then let it rest covered.' },
    effect: { uk: 'Зерна залишаться окремими, а страва буде менш клейкою.', en: 'The grains stay separate and the dish is less sticky.' },
    method: { uk: 'Кількість води й час можуть відрізнятися від рецепта. Звіряйтеся з упаковкою.', en: 'Water and cooking time may differ from the recipe. Check the package.' },
    source: 'https://chatelaine.com/recipes/chatelainekitchen/long-grain-vs-short-grain-rice/',
    allergens: [], excludedDiets: [], dislikes: [],
  },
  {
    id: 'wholewheat-pasta', category: 'pasta', from: 'pasta', to: 'wholewheat_pasta', units: ['g'],
    recipeIds: ['tomato-basil-pasta', 'pasta-creamy-chicken', 'spaghetti-carbonara', 'tuna-pea-pasta', 'pasta-brown-butter-mushrooms',
      'cottage-cheese-onion-macaroni', 'pumpkin-cream-pasta', 'tomato-beef-macaroni-bake', 'green-bean-pasta-bake', 'spinach-cottage-cheese-pasta-bake'], ratio: 1,
    context: { uk: 'Суха паста, яку відварюють і поєднують із соусом або запікають.', en: 'Dried pasta boiled and tossed with a sauce or baked.' },
    notFor: { uk: 'Безглютенове харчування: цільнозернова паста містить глютен.', en: 'Gluten-free eating: whole-wheat pasta contains gluten.' },
    name: { uk: 'Цільнозернова паста', en: 'Whole-wheat pasta' },
    ingredientNote: { uk: 'подібної форми', en: 'a similar shape' },
    instructions: { uk: 'Варіть за часом з упаковки й скуштуйте за 1–2 хвилини до кінця. Для запікання недоварюйте так само, як указано в рецепті.',
      en: 'Cook for the package time and taste 1–2 minutes early. For bakes, undercook it as the recipe says.' },
    effect: { uk: 'Смак горіховіший, текстура щільніша. Паста легко розварюється, тому не передержуйте її.', en: 'The flavor is nuttier and the texture firmer. It turns mushy easily, so do not overcook it.' },
    source: 'https://wholegrainscouncil.org/print/blog/2017/02/how-boost-your-whole-grain-consumption-modifying-your-favorite-dinner-recipes',
    allergens: ['gluten'], excludedDiets: ['gluten_free', 'keto'], dislikes: [],
  },
  {
    id: 'cornstarch-for-sauce-flour', category: 'flour', from: 'flour', to: 'corn_starch', units: ['g', 'tbsp'],
    recipeIds: ['koettbullar', 'milk-poached-chicken-leek'], ratio: 0.5,
    context: { uk: 'Борошно, яким загущують вершковий або молочний соус на плиті.', en: 'Flour used to thicken a cream or milk sauce on the stove.' },
    notFor: { uk: 'Тісто, випічка, панірування, котлети та кислі томатні соуси.', en: 'Dough, baking, breading, patties and acidic tomato sauces.' },
    name: { uk: 'Кукурудзяний крохмаль', en: 'Cornstarch' },
    instructions: { uk: 'Розмішайте крохмаль у 2 ст. л. холодної рідини. Влийте наприкінці в киплячий соус і варіть 1–2 хвилини, помішуючи.',
      en: 'Mix the cornstarch into 2 tbsp of cold liquid. Stir it into the simmering sauce at the end and cook 1–2 minutes.' },
    effect: { uk: 'Соус стане прозорішим і глянцевим. Після довгого кипіння він може знову порідшати.', en: 'The sauce turns clearer and glossier. Long boiling can thin it again.' },
    method: { uk: 'Крохмаль не обсмажують у жирі. Його додають у кінці, розмішавши в холодній рідині. Кроки рецепта змінено.',
      en: 'Cornstarch is not cooked in fat. Add it at the end, mixed into cold liquid. The recipe steps are updated.' },
    source: 'https://www.foodnetwork.com/how-to/packages/food-network-essentials/cornstarch-substitute',
    allergens: [], excludedDiets: ['keto'], dislikes: [],
    patches: {
      koettbullar: {
        uk: [['збити борошно з жиром, що залишився, влити бульйон і решту вершків, додати сою і варити 5 хвилин до соусу.',
          'влити бульйон і решту вершків, додати сою й довести до кипіння. Крохмаль розмішати в 2 ст. л. холодної води, влити, помішуючи, і варити 1–2 хвилини до загустіння.']],
        en: [['whisk the flour into the remaining fat, pour in the stock and the rest of the cream, add the soy and cook five minutes to a sauce.',
          'pour the stock and the rest of the cream into the remaining fat, add the soy and bring to a simmer. Mix the cornstarch into 2 tbsp of cold water, stir it in and cook 1–2 minutes until thick.']],
      },
      'milk-poached-chicken-leek': {
        uk: [['Присипте борошном, перемішайте й поступово влийте молоко.', 'Поступово влийте молоко.'],
          ['Якщо соус рідкий, трохи уваріть без кришки.', 'Розмішайте крохмаль у 2 ст. л. холодної води, влийте в соус і варіть 1–2 хв, помішуючи, до загустіння.']],
        en: [['Stir in flour, then gradually add milk.', 'Gradually add the milk.'],
          ['Reduce the sauce uncovered a little if thin.', 'Mix the cornstarch into 2 tbsp of cold water, stir it into the sauce and cook 1–2 min until thick.']],
      },
    },
  },
  {
    id: 'ghee-for-frying-butter', category: 'fats', from: 'butter', to: 'ghee', units: ['g'],
    recipeIds: ['murgh-makhani', 'koettbullar', 'lohikeitto', 'kulajda', 'green-pea-cream-soup', 'cauliflower-potato-cream-soup',
      'barley-mushroom-carrot-pilaf', 'spinach-leek-egg-soup', 'chicken-livers-caramelized-onion', 'chicken-mushroom-pot-pie',
      'poltava-steamed-halushky-onion', 'mushroom-filled-crepes', 'french-toast-sauteed-apples'], ratio: 1,
    context: { uk: 'Вершкове масло, на якому обсмажують або припускають овочі, м’ясо чи млинці.', en: 'Butter used to fry or soften vegetables, meat or crepes.' },
    notFor: { uk: 'Пісочне й листкове тісто, креми, бутерброди та «коричневе» масло: там потрібні вода й молочні білки масла.',
      en: 'Shortcrust and puff pastry, creams, spreading and brown butter, which need the water and milk solids in butter.' },
    name: { uk: 'Топлене масло гхі', en: 'Ghee' },
    instructions: { uk: 'Відміряйте стільки ж гхі й використайте його на тих самих етапах смаження чи припускання.', en: 'Measure the same weight of ghee and use it in the same frying or softening steps.' },
    effect: { uk: 'Гхі менше пригорає і має горіховий смак. Жиру в страві трохи більше, бо в гхі немає води.', en: 'Ghee burns less and tastes nutty. The dish has a little more fat because ghee contains no water.' },
    source: 'https://www.masterclass.com/articles/ghee-vs-clarified-butter-similarities-and-differences-between-ghee-and-butter',
    allergens: ['dairy'], excludedDiets: ['vegan', 'fasting'], dislikes: [],
  },
  {
    id: 'olive-oil-for-dressing', category: 'fats', from: 'oil', to: 'olive_oil', units: ['tsp', 'tbsp', 'ml'],
    recipeIds: ['cabbage-carrot-salad', 'cabbage-apple-slaw', 'tomato-cucumber-cottage-cheese', 'lentil-beetroot-dill-salad', 'cucumber-dill-barley-salad',
      'raw-beet-apple-carrot-slaw', 'herring-barley-beet-salad', 'beet-orange-yogurt-salad', 'red-cabbage-and-barley-salad',
      'cabbage-apple-cooked-sprout-salad', 'mustard-scallion-new-potatoes'], ratio: 1,
    context: { uk: 'Олія в холодній заправці салату або для поливання готової страви.', en: 'Oil in a cold salad dressing or drizzled over a finished dish.' },
    notFor: { uk: 'Смаження у фритюрі та на сильному вогні, випічка з нейтральним смаком.', en: 'Deep-frying, high-heat frying and baking that needs a neutral flavor.' },
    name: { uk: 'Оливкова олія extra virgin', en: 'Extra virgin olive oil' },
    instructions: { uk: 'Відміряйте стільки ж оливкової олії й додайте її в заправку перед подачею.', en: 'Measure the same volume of olive oil and add it to the dressing before serving.' },
    effect: { uk: 'Заправка матиме фруктовий, трохи гіркуватий смак. Соняшникового аромату не буде.', en: 'The dressing tastes fruity and slightly bitter, without the sunflower aroma.' },
    source: 'https://extension.illinois.edu/blogs/simply-nutritious-quick-and-delicious/2017-03-29-are-oils-interchangeable',
    allergens: [], excludedDiets: [], dislikes: [], nutrition: 'same',
  },
  {
    id: 'smoked-paprika', category: 'spices', from: 'paprika', to: 'smoked_paprika', units: ['g'],
    recipeIds: ['rustic-red-lentil-tomato-soup', 'cabbage-carrot-rice-pilaf', 'paprika-roasted-cabbage-wedges', 'hasselback-potatoes',
      'paprika-potato-wedges', 'paprika-chicken-onions', 'oven-chicken-pepper-skewers', 'sliced-pork-carrot-roast', 'beef-cabbage-tomato-braise',
      'white-bean-pumpkin-stew', 'chickpea-cabbage-tomato-stew', 'oat-crusted-chicken-strips', 'prune-glazed-baked-ribs', 'cornmeal-hake-cutlets',
      'roasted-pumpkin-buckwheat-seeds', 'cauliflower-steaks-mustard-yogurt', 'garlic-roast-chickpea-nut-mix', 'cornmeal-crispy-cauliflower-bites'], ratio: 0.5,
    context: { uk: 'Солодка паприка в солоних запечених, тушкованих або смажених стравах.', en: 'Sweet paprika in savory roasted, braised or fried dishes.' },
    notFor: { uk: 'Десерти, ніжні вершкові соуси й страви, де паприка дає лише колір.', en: 'Desserts, delicate cream sauces and dishes where paprika only adds color.' },
    name: { uk: 'Копчена паприка', en: 'Smoked paprika' },
    instructions: { uk: 'Додайте половину кількості з рецепта на тому самому етапі. Скуштуйте й за потреби додайте ще трохи.',
      en: 'Add half the amount on the same step. Taste and add a little more if needed.' },
    effect: { uk: 'З’явиться виразний димний аромат. Колір буде трохи менш яскравим.', en: 'It adds a pronounced smoky aroma. The color is a little less vivid.' },
    source: 'https://www.americastestkitchen.com/cookscountry/articles/7114-whats-the-difference-between-sweet-paprika-smoked-paprika-and-hot-paprika',
    allergens: [], excludedDiets: [], dislikes: [],
  },
  {
    id: 'dijon-mustard', category: 'sauces', from: 'mustard', to: 'dijon_mustard', units: ['g'],
    recipeIds: ['mustard-baked-chicken-thighs', 'oven-pork-with-apples', 'cabbage-corn-dill-salad', 'chicken-apple-celery-salad',
      'cold-chicken-dill-noodle-salad', 'bacon-wrapped-chicken-roll', 'prune-glazed-baked-ribs', 'pork-loin-mushroom-roulade',
      'dill-mustard-crusted-salmon', 'mustard-scallion-new-potatoes', 'steamed-cabbage-carrot-mustard', 'cauliflower-steaks-mustard-yogurt',
      'red-cabbage-and-barley-salad', 'leftover-pork-cabbage-lavash-fold', 'ukrainian-smoked-pork-bean-bake'], ratio: 1,
    context: { uk: 'Столова гірчиця в заправці, маринаді, глазурі або соусі.', en: 'Table mustard in a dressing, marinade, glaze or sauce.' },
    notFor: { uk: 'Страви, де потрібна саме гостра гірчиця як окрема приправа до подачі.', en: 'Dishes that need hot mustard served on the side.' },
    name: { uk: 'Діжонська гірчиця', en: 'Dijon mustard' },
    instructions: { uk: 'Додайте стільки ж діжонської гірчиці на тому самому етапі й добре розмішайте.', en: 'Add the same amount of Dijon mustard on the same step and mix well.' },
    effect: { uk: 'Смак м’якший і винний. Заправка краще тримає емульсію.', en: 'The flavor is milder and winey. Dressings stay emulsified longer.' },
    source: 'https://www.americastestkitchen.com/how-tos/6627-what-kind-of-mustard-should-be-used-in-a-vinaigrette',
    allergens: ['mustard'], excludedDiets: [], dislikes: [],
  },
  {
    id: 'greek-yogurt-for-mayonnaise', category: 'sauces', from: 'mayonnaise', to: 'greek_yogurt', units: ['g'],
    recipeIds: ['causa-limena', 'layered-herring-beetroot-salad', 'layered-beet-potato-egg-salad', 'chicken-prune-walnut-layered-salad'], ratio: 1,
    context: { uk: 'Майонез як холодна заправка шаруватого або картопляного салату.', en: 'Mayonnaise as a cold dressing in layered or potato salads.' },
    notFor: { uk: 'Запікання, випічка та гарячі соуси.', en: 'Baking, roasting and hot sauces.' },
    safety: { uk: 'Йогурт містить молоко. Зберігайте салат у холодильнику й з’їжте протягом доби.', en: 'Yogurt contains milk. Keep the salad refrigerated and eat it within a day.' },
    name: { uk: 'Грецький йогурт', en: 'Greek yogurt' },
    ingredientNote: { uk: 'густий, без цукру', en: 'thick, unsweetened' },
    instructions: { uk: 'Візьміть густий несолодкий грецький йогурт. Посоліть його й змащуйте шари безпосередньо перед подачею.',
      en: 'Use thick unsweetened Greek yogurt. Season it and spread the layers shortly before serving.' },
    effect: { uk: 'Салат стане легшим і кислішим. Шари можуть трохи пустити рідину, якщо салат довго стоїть.', en: 'The salad is lighter and tangier. Layers may weep a little if it stands for long.' },
    source: 'https://chowhound.com/1568810/one-simple-swap-greek-yogurt-potato-salad',
    allergens: ['dairy'], excludedDiets: ['vegan', 'fasting'], dislikes: [],
  },
  {
    id: 'panko-coating', category: 'baking', from: 'breadcrumbs', to: 'panko', units: ['g'],
    recipeIds: ['beef-onion-breaded-cutlets', 'hake-dill-fishcakes', 'pan-fried-breaded-cod', 'salmon-spring-onion-fishcakes',
      'leftover-rice-curd-cinnamon-croquettes'], ratio: 1,
    context: { uk: 'Сухарі для зовнішнього панірування перед смаженням або запіканням.', en: 'Breadcrumbs used as an outer coating before frying or baking.' },
    notFor: { uk: 'Сухарі всередині фаршу, начинки або тіста: там вони зв’язують масу.', en: 'Breadcrumbs mixed into mince, fillings or dough, where they bind the mixture.' },
    name: { uk: 'Сухарі панко', en: 'Panko breadcrumbs' },
    instructions: { uk: 'Обваляйте продукт у панко так само, як у сухарях, і злегка притисніть. Смажте на середньому вогні.',
      en: 'Coat the food in panko as you would in breadcrumbs and press lightly. Fry over medium heat.' },
    effect: { uk: 'Скоринка стане легшою та хрусткішою й вбере менше олії. Панко займає більший об’єм, тож може залишитися.',
      en: 'The crust is lighter, crisper and absorbs less oil. Panko is bulkier, so some may be left over.' },
    source: 'https://www.foodnetwork.com/how-to/packages/food-network-essentials/what-is-panko',
    allergens: ['gluten'], excludedDiets: ['gluten_free'], dislikes: [],
  },
];

/** Replacements that were reviewed and deliberately left out. Tests keep the rule base from offering them. */
export const refusedSubstitutions: readonly { from: string; to?: string; recipeIds: readonly string[]; reason: Bilingual }[] = [
  { from: 'eggs', recipeIds: ['cheese-omelette-herbs', 'baked-fluffy-omelette', 'potato-leek-frittata', 'sharlotka-apple-sponge', 'chicken-egg-batter-chops'],
    reason: { uk: 'Яйця є основою омлету, розпушують бісквіт і тримають кляр. Одна заміна не виконує всі ці ролі.',
      en: 'Eggs are the base of an omelette, leaven sponge cake and hold batter together. No single substitute does all of this.' } },
  { from: 'butter', recipeIds: ['quiche-lorraine', 'cherry-sour-cream-tart', 'pear-sour-cream-shortbread-tart', 'honey-walnut-shortbread-triangles', 'sernik', 'pasta-brown-butter-mushrooms'],
    reason: { uk: 'У пісочному тісті потрібне холодне тверде масло з водою, а «коричневе» масло потребує молочних білків.',
      en: 'Shortcrust needs cold, solid butter with its water, and brown butter needs its milk solids.' } },
  { from: 'milk', to: 'lactose_free_milk', recipeIds: [],
    reason: { uk: 'Безлактозне молоко не підходить при алергії на молочний білок.', en: 'Lactose-free milk is not safe for a milk-protein allergy.' } },
  { from: 'dry_yeast', to: 'fresh_yeast', recipeIds: [],
    reason: { uk: 'Співвідношення залежить від типу сухих дріжджів, який у рецептах не вказано.', en: 'The ratio depends on the dry yeast type, which the recipes do not specify.' } },
  { from: 'baking_powder', to: 'soda', recipeIds: [],
    reason: { uk: 'Сода потребує кислоти в тісті, тому пряма заміна змінює рецептуру.', en: 'Baking soda needs acid in the batter, so a direct swap changes the formula.' } },
  { from: 'cottage_cheese', to: 'ricotta', recipeIds: ['breakfast-syrnyky'],
    reason: { uk: 'Рикота вологіша: сирники розпливаються без зміни кількості борошна.', en: 'Ricotta is wetter, so syrnyky spread unless the flour is changed.' } },
  { from: 'sour_cream', to: 'yogurt', recipeIds: ['pasta-creamy-chicken', 'chicken-sour-cream-dill', 'beef-mushroom-sour-cream'],
    reason: { uk: 'У гарячому соусі йогурт може згорнутися.', en: 'Yogurt can curdle in a hot sauce.' } },
];
