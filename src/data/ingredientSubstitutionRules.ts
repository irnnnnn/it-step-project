import type { RecipeNutrition, RecipeUnit } from '@/src/types/navigation';
import type { AllergenId, DietStyleId, DislikedFoodId } from '@/src/types/supermarket';

type Bilingual = { uk: string; en: string };
type TextPatch = [find: string | RegExp, replace: string];

export interface IngredientSubstitutionRule {
  id: string;
  from: string;
  to: string;
  units: readonly RecipeUnit[];
  recipeIds: readonly string[];
  ratio: number;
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
    id: 'plain-greek-yogurt', from: 'sour_cream', to: 'yogurt', units: ['g'],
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
    id: 'canned-tomatoes', from: 'tomato', to: 'tinned_tomatoes', units: ['g'],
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
    id: 'fresh-parsley', from: 'dill', to: 'parsley', units: ['g'],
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
    id: 'refined-sunflower-oil', from: 'olive_oil', to: 'oil', units: ['tsp', 'tbsp', 'ml'],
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
];
