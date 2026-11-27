import type { DemoRecipe } from '@/src/types/navigation';
import type {
  AllergenId,
  DietStyleId,
  DislikedFoodId,
  KitchenApplianceId,
  MealTypeId,
  RecipeVibeId,
} from '@/src/types/supermarket';

export interface PlannerRecipe extends DemoRecipe {
  meals: MealTypeId[];
  diets: DietStyleId[];
  vibes: RecipeVibeId[];
  allergens: AllergenId[];
  dislikableIngredients: DislikedFoodId[];
  appliances: KitchenApplianceId[];
  pantryIds: string[];
  estimatedCostPer4PortionsUah: number;
}

export const PLANNER_RECIPES: PlannerRecipe[] = [
  {
    id: 'ukrainian-borscht',
    category: 'Обід',
    title: 'Український домашній борщ',
    imageSrc: '/src/assets/images/recipe_ukrainian_borscht_1795555483773.jpg',
    imageAlt:
      'Насичений рубіновий український борщ у керамічній мисці зі сметаною, свіжим кропом та житнім хлібом',
    aspectClassName: 'aspect-[3/4]',
    columnClassName: 'lg:col-span-4',
    cookingTimeMinutes: 60,
    servingsLabel: '6 порцій',
    shortDescription:
      'Наваристий, ароматний борщ зі стиглим буряком, капустою, картоплею та свіжим кропом.',
    meals: ['lunch', 'dinner'],
    diets: ['no_limits', 'balanced', 'gluten_free'],
    vibes: ['home_classic', 'one_pan'],
    allergens: ['dairy'],
    dislikableIngredients: ['beetroot', 'onion', 'garlic'],
    appliances: ['stove', 'multicooker'],
    pantryIds: ['beef', 'beetroot', 'potato', 'cabbage', 'carrot', 'onion', 'tomato_paste', 'garlic', 'herbs', 'sour_cream'],
    estimatedCostPer4PortionsUah: 240,
    ingredients: [
      { name: 'Яловичина або свинина на кістці', amount: '500 г' },
      { name: 'Буряк середній', amount: '2 шт.' },
      { name: 'Картопля', amount: '4 шт.' },
      { name: 'Білоголова капуста', amount: '300 г' },
      { name: 'Морква та цибуля', amount: 'по 1 шт.' },
      { name: 'Томатна паста', amount: '2 ст. л.' },
      { name: 'Часник, кріп, лавровий лист', amount: 'до смаку' },
      { name: 'Сметана для подачі', amount: 'за бажанням' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Зваріть бульйон',
        instruction:
          'Залийте м’ясо холодною водою (близько 2,5 л), доведіть до кипіння, зніміть піну та варіть на тихому вогні 35–40 хвилин із лавровим листом.',
      },
      {
        stepNumber: '02',
        title: 'Підготуйте овочі',
        instruction:
          'Наріжте картоплю кубиками, тонко нашаткуйте капусту, а буряк і моркву натріть на великій тертці. Дрібно посічіть цибулю.',
      },
      {
        stepNumber: '03',
        title: 'Зробіть засмажку',
        instruction:
          'На олії обсмажте цибулю й моркву до м’якості, додайте буряк і томатну пасту, влийте трохи бульйону та тушкуйте під кришкою 10 хвилин.',
      },
      {
        stepNumber: '04',
        title: 'Зберіть борщ',
        instruction:
          'У киплячий бульйон опустіть картоплю на 10 хвилин, далі додайте капусту й бурякову засмажку. Варіть ще 8–10 хвилин на слабкому вогні.',
      },
      {
        stepNumber: '05',
        title: 'Настоювання та подача',
        instruction:
          'Додайте подрібнений часник і кріп, посоліть, поперчіть і дайте борщу настоятися під кришкою 15 хвилин. Подавайте зі сметаною та житнім хлібом.',
      },
    ],
  },
  {
    id: 'vegetable-ragout',
    category: 'Вечеря',
    title: 'Рагу з овочів',
    imageSrc: '/src/assets/images/recipe_vegetable_ragout_1795555484614.jpg',
    imageAlt:
      'Тушковане овочеве рагу з картоплею, морквою, кабачками, солодким перцем і свіжою петрушкою',
    aspectClassName: 'aspect-square',
    columnClassName: 'lg:col-span-4 lg:mt-10',
    cookingTimeMinutes: 35,
    servingsLabel: '4 порції',
    shortDescription:
      'Легка, барвиста страва з ніжних тушкованих овочів у томатному соусі зі свіжою зеленню.',
    meals: ['lunch', 'dinner'],
    diets: ['no_limits', 'vegan', 'vegetarian', 'fasting', 'gluten_free', 'balanced'],
    vibes: ['fresh_veggies', 'one_pan', 'home_classic'],
    allergens: [],
    dislikableIngredients: ['zucchini', 'bell_pepper', 'onion', 'garlic'],
    appliances: ['stove', 'multicooker'],
    pantryIds: ['potato', 'zucchini', 'pepper', 'carrot', 'onion', 'tomato', 'oil', 'garlic', 'herbs'],
    estimatedCostPer4PortionsUah: 165,
    ingredients: [
      { name: 'Картопля', amount: '400 г' },
      { name: 'Кабачок або цукіні', amount: '1 шт.' },
      { name: 'Солодкий перець', amount: '2 шт.' },
      { name: 'Морква та цибуля', amount: 'по 1 шт.' },
      { name: 'Помідори або томати у власному соку', amount: '250 г' },
      { name: 'Олія, часник, петрушка', amount: 'до смаку' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Наріжте овочі однаковими шматочками',
        instruction:
          'Очистьте картоплю й моркву, наріжте середнім кубиком. Так само наріжте кабачок, солодкий перець та цибулю.',
      },
      {
        stepNumber: '02',
        title: 'Обсмажте основу',
        instruction:
          'У глибокій сковороді чи сотейнику розігрійте олію та пасеруйте цибулю з морквою 5 хвилин до золотистого відтінку.',
      },
      {
        stepNumber: '03',
        title: 'Додайте картоплю та перець',
        instruction:
          'Висипте картоплю й солодкий перець, перемішайте, влийте 100 мл води або овочевого бульйону та тушкуйте під кришкою 12 хвилин.',
      },
      {
        stepNumber: '04',
        title: 'З’єднайте з кабачком і томатами',
        instruction:
          'Додайте кабачок, подрібнені томати, сіль і чорний перець. Тушкуйте ще 10 хвилин до ніжності всіх овочів.',
      },
      {
        stepNumber: '05',
        title: 'Завершення аромату',
        instruction:
          'Наприкінці додайте дрібно нарізаний часник і свіжу петрушку, зніміть з вогню та подавайте теплим.',
      },
    ],
  },
  {
    id: 'homemade-plov',
    category: 'Обід',
    title: 'Ароматний домашній плов',
    imageSrc: '/src/assets/images/recipe_homemade_plov_1795555485035.jpg',
    imageAlt:
      'Розсипчастий золотистий плов із ніжним м’ясом, соломкою моркви, цілою голівкою часнику та зеленню',
    aspectClassName: 'aspect-[16/10]',
    columnClassName: 'lg:col-span-4 lg:mt-4',
    cookingTimeMinutes: 50,
    servingsLabel: '5 порцій',
    shortDescription:
      'Розсипчастий рис із соковитим м’ясом, солодкою морквою, зірою та цілим запеченим часником.',
    meals: ['lunch', 'dinner'],
    diets: ['no_limits', 'high_protein', 'gluten_free', 'balanced'],
    vibes: ['home_classic', 'one_pan'],
    allergens: [],
    dislikableIngredients: ['onion', 'garlic'],
    appliances: ['stove', 'multicooker'],
    pantryIds: ['rice', 'pork', 'beef', 'carrot', 'onion', 'garlic', 'oil'],
    estimatedCostPer4PortionsUah: 280,
    ingredients: [
      { name: 'Довгозернистий рис', amount: '400 г' },
      { name: 'Свинина, яловичина або куряче стегно', amount: '500 г' },
      { name: 'Морква', amount: '2 великі шт.' },
      { name: 'Цибуля ріпчаста', amount: '2 шт.' },
      { name: 'Голівка часнику', amount: '1 шт.' },
      { name: 'Зіра, куркума, барбарис, сіль', amount: 'до смаку' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Промийте рис та підготуйте продукти',
        instruction:
          'Промийте рис у прохолодній воді 3–4 рази до прозорості та залиште на 15 хвилин. Наріжте м’ясо середніми шматками, цибулю півкільцями, а моркву — соломкою.',
      },
      {
        stepNumber: '02',
        title: 'Обсмажте м’ясо й овочі',
        instruction:
          'У товстостінній каструлі чи казані добре розігрійте олію, обсмажте м’ясо до рум’яної скоринки, додайте цибулю й готуйте ще 5 хвилин.',
      },
      {
        stepNumber: '03',
        title: 'Приготуйте зірвак',
        instruction:
          'Додайте моркву, зіру, куркуму та сіль. Через 5 хвилин влийте гарячу воду так, щоб вона злегка покрила м’ясо, й тушкуйте 15 хвилин.',
      },
      {
        stepNumber: '04',
        title: 'Закладіть рис і часник',
        instruction:
          'Рівномірно викладіть рис поверх м’яса, не перемішуючи, занурте в центр цілу помиту голівку часнику й обережно влийте гарячу воду на 1,5 см вище рівня рису.',
      },
      {
        stepNumber: '05',
        title: 'Упарте до розсипчастості',
        instruction:
          'Коли вода випарується з поверхні, накрийте щільно кришкою, зменште вогонь до мінімуму та томіть 15–20 хвилин. Перемішайте перед подачею.',
      },
    ],
  },
  {
    id: 'herb-chicken-veggies',
    category: 'Вечеря',
    title: 'Куряче філе з запеченими овочами та зеленню',
    imageSrc: '/src/assets/images/editorial_hero_dish_1795555066340.jpg',
    imageAlt:
      'Запечене куряче філе з травами, томатами чері, кабачками та зеленню',
    aspectClassName: 'aspect-[4/3]',
    columnClassName: '',
    cookingTimeMinutes: 25,
    servingsLabel: '4 порції',
    shortDescription:
      'Білкове блюдо без зайвих вуглеводів: ніжне філе, цукіні, чері та свіжа петрушка на одному деку.',
    meals: ['lunch', 'dinner'],
    diets: ['no_limits', 'keto', 'high_protein', 'gluten_free', 'balanced'],
    vibes: ['quick_simple', 'fresh_veggies', 'one_pan'],
    allergens: [],
    dislikableIngredients: ['zucchini', 'onion'],
    appliances: ['oven', 'airfryer', 'stove'],
    pantryIds: ['chicken_fillet', 'zucchini', 'tomato', 'carrot', 'onion', 'herbs', 'oil'],
    estimatedCostPer4PortionsUah: 235,
    ingredients: [
      { name: 'Філе куряче', amount: '600 г' },
      { name: 'Кабачок або цукіні', amount: '1 шт.' },
      { name: 'Помідори чері', amount: '250 г' },
      { name: 'Морква молода', amount: '2 шт.' },
      { name: 'Олія оливкова, кріп, петрушка', amount: 'до смаку' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Замаринуйте філе та овочі',
        instruction:
          'Змастіть куряче філе олією, сіллю, перцем і сушеними травами. Наріжте кабачок кружальцями, а моркву — уздовж.',
      },
      {
        stepNumber: '02',
        title: 'Викладіть на одне деко або в аерогриль',
        instruction:
          'Розкладіть м’ясо та овочі в один шар, додайте цілі томати чері.',
      },
      {
        stepNumber: '03',
        title: 'Запікайте до золотистості',
        instruction:
          'Готуйте 20–22 хвилини при 190°C у духовці або 15 хвилин в аерогрилі. Посипте свіжою зеленню перед подачею.',
      },
    ],
  },
  {
    id: 'breakfast-syrnyky',
    category: 'Сніданок',
    title: 'Ніжні сирники з ягодами та сметаною',
    imageSrc: '/src/assets/images/editorial_breakfast_syrnyky_1795555067128.jpg',
    imageAlt:
      'Золотисті домашні сирники зі сметаною, свіжими ягодами та медом',
    aspectClassName: 'aspect-[3/4]',
    columnClassName: '',
    cookingTimeMinutes: 20,
    servingsLabel: '3 порції',
    shortDescription:
      'Теплий класичний сніданок із кисломолочного сиру, який готується за 20 хвилин.',
    meals: ['breakfast', 'snack'],
    diets: ['no_limits', 'vegetarian', 'high_protein', 'balanced'],
    vibes: ['quick_simple', 'home_classic'],
    allergens: ['dairy', 'eggs', 'gluten', 'honey'],
    dislikableIngredients: ['raisins'],
    appliances: ['stove', 'airfryer'],
    pantryIds: ['cottage_cheese', 'eggs', 'flour', 'sour_cream', 'berries', 'butter'],
    estimatedCostPer4PortionsUah: 175,
    ingredients: [
      { name: 'Кисломолочний сир 9%', amount: '400 г' },
      { name: 'Яйце куряче', amount: '1 шт.' },
      { name: 'Борошно пшеничне', amount: '3 ст. л.' },
      { name: 'Ягоди та сметана для подачі', amount: 'до смаку' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Замісіть сирну основу',
        instruction:
          'Розімніть сир виделкою, додайте яйце, дрібку солі, цукор або мед і 2 ложки борошна.',
      },
      {
        stepNumber: '02',
        title: 'Сформуйте сирники',
        instruction:
          'Змоченими руками сформуйте акуратні шайбочки та злегка обваляйте в борошні.',
      },
      {
        stepNumber: '03',
        title: 'Підрум’яньте на сковороді',
        instruction:
          'Смажте на середньому вогні по 3–4 хвилини з кожного боку до апетитної скоринки. Подавайте зі сметаною та ягодами.',
      },
    ],
  },
  {
    id: 'pumpkin-cream-soup',
    category: 'Обід',
    title: 'Оксамитовий крем-суп із гарбуза та моркви',
    imageSrc: '/src/assets/images/editorial_lunch_soup_1795555067277.jpg',
    imageAlt:
      'Теплий гарбузовий крем-суп у глиняній мисці з насінням та хлібом',
    aspectClassName: 'aspect-square',
    columnClassName: '',
    cookingTimeMinutes: 30,
    servingsLabel: '4 порції',
    shortDescription:
      'Легкий овочевий крем-суп у блендері — підходить для пісного, веганського та легкого меню.',
    meals: ['lunch', 'dinner', 'snack'],
    diets: ['no_limits', 'vegan', 'vegetarian', 'fasting', 'gluten_free', 'balanced'],
    vibes: ['quick_simple', 'fresh_veggies', 'one_pan'],
    allergens: [],
    dislikableIngredients: ['onion', 'garlic'],
    appliances: ['blender', 'stove', 'oven'],
    pantryIds: ['pumpkin', 'carrot', 'onion', 'garlic', 'oil', 'rye_bread'],
    estimatedCostPer4PortionsUah: 140,
    ingredients: [
      { name: 'Гарбуз очищений', amount: '600 г' },
      { name: 'Морква та цибуля', amount: 'по 1 шт.' },
      { name: 'Оливкова або соняшникова олія', amount: '2 ст. л.' },
      { name: 'Сіль, мускатний горіх, насіння', amount: 'до смаку' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Підготуйте та протушкуйте овочі',
        instruction:
          'Наріжте гарбуз і моркву кубиками, обсмажте з цибулею 5 хвилин, залийте водою на 1 см і варіть 15–18 хвилин до м’якості.',
      },
      {
        stepNumber: '02',
        title: 'Збийте блендером',
        instruction:
          'Перебийте овочі з частиною відвару блендером до ніжної кремової текстури, приправте сіллю та спеціями.',
      },
      {
        stepNumber: '03',
        title: 'Подача',
        instruction:
          'Розлийте в тарілки, прикрасьте насінням або грінками зі свіжого хліба.',
      },
    ],
  },
  {
    id: 'tomato-basil-pasta',
    category: 'Вечеря',
    title: 'Паста з печеними томатами та базиліком',
    imageSrc: '/src/assets/images/editorial_dinner_pasta_1795555068197.jpg',
    imageAlt:
      'Домашня паста тальятеле з печеними томатами чері, часником і зеленню',
    aspectClassName: 'aspect-[16/10]',
    columnClassName: '',
    cookingTimeMinutes: 20,
    servingsLabel: '2 порції',
    shortDescription:
      'Швидка й ароматна вечеря зі свіжих помідорів, часнику та оливкової олії за 20 хвилин.',
    meals: ['lunch', 'dinner'],
    diets: ['no_limits', 'vegan', 'vegetarian', 'fasting', 'balanced'],
    vibes: ['quick_simple', 'fresh_veggies'],
    allergens: ['gluten'],
    dislikableIngredients: ['garlic'],
    appliances: ['stove', 'microwave'],
    pantryIds: ['pasta', 'tomato', 'garlic', 'oil', 'herbs'],
    estimatedCostPer4PortionsUah: 155,
    ingredients: [
      { name: 'Макарони або тальятеле', amount: '250 г' },
      { name: 'Помідори чері або стиглі томати', amount: '300 г' },
      { name: 'Часник і свіжа зелень', amount: 'до смаку' },
      { name: 'Олія оливкова або соняшникова', amount: '2 ст. л.' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Відваріть пасту',
        instruction:
          'Опустіть макарони в підсолену киплячу воду на час, вказаний на упаковці, зберігши 50 мл води з-під пасти.',
      },
      {
        stepNumber: '02',
        title: 'Приготуйте томатний соус',
        instruction:
          'На сковороді прогрійте часник в олії, додайте розрізані томати й тушкуйте 7 хвилин до соковитого соусу.',
      },
      {
        stepNumber: '03',
        title: 'Змішайте та подавайте',
        instruction:
          'Перекладіть пасту в соус, влийте ложку води з-під варіння, перемішайте зі свіжою зеленню й подавайте одразу.',
      },
    ],
  },
  {
    id: 'roasted-chicken-potatoes',
    category: 'Вечеря',
    title: 'Запечена картопля з курячим філе та розмарином',
    imageSrc: '/src/assets/images/recipe_roasted_chicken_potatoes_1795554592208.jpg',
    imageAlt:
      'Запечене куряче філе з рум’яною картоплею, часником та розмарином у керамічній формі',
    aspectClassName: 'aspect-[4/3]',
    columnClassName: '',
    cookingTimeMinutes: 40,
    servingsLabel: '4 порції',
    shortDescription:
      'Ситна родинна страва в духовці чи мультиварці без зайвого клопоту й посуду.',
    meals: ['lunch', 'dinner'],
    diets: ['no_limits', 'high_protein', 'gluten_free', 'balanced'],
    vibes: ['home_classic', 'one_pan'],
    allergens: [],
    dislikableIngredients: ['garlic'],
    appliances: ['oven', 'airfryer', 'multicooker'],
    pantryIds: ['chicken_fillet', 'potato', 'garlic', 'oil'],
    estimatedCostPer4PortionsUah: 225,
    ingredients: [
      { name: 'Картопля', amount: '700 г' },
      { name: 'Куряче філе або стегно', amount: '550 г' },
      { name: 'Часник', amount: '4 зубчики' },
      { name: 'Олія, сіль, перець, розмарин', amount: 'до смаку' },
    ],
    steps: [
      {
        stepNumber: '01',
        title: 'Підготуйте картоплю та курку',
        instruction:
          'Наріжте картоплю половинками або скибками, курятину — великими шматками. Перемішайте з олією, сіллю та травами.',
      },
      {
        stepNumber: '02',
        title: 'Запечіть в одній формі',
        instruction:
          'Викладіть усе в форму для запікання, додайте зубчики часнику й запікайте 35–40 хвилин при 190°C до рум’яної скоринки.',
      },
    ],
  },
];
