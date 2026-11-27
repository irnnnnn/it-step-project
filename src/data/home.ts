import type {
  DemoRecipe,
  HowItWorksStep,
  NavItem,
} from '@/src/types/navigation';

export const BRAND_NAME = 'Смакота';

export const BRAND_SHORT_DESCRIPTION =
  'Сучасний помічник для домашньої кухні, що перетворює звичайні продукти з вашого холодильника на теплі й натхненні страви щодня.';

export const NAV_ITEMS: NavItem[] = [
  { label: 'Головна', href: '/' },
  { label: 'Мої продукти', href: '/pantry' },
  { label: 'Рецепти', href: '/recipes' },
  { label: 'Список покупок', href: '/shopping-list' },
];

export const HERO_CONTENT = {
  headlineLead: 'Смачні ідеї',
  headlineAccent: 'з того, що є вдома',
  description:
    'Не знаєш, що приготувати? Знайди нові рецепти зі звичних продуктів, переглянь КБЖУ та сплануй бюджет без зайвих витрат',
  primaryCta: 'Що приготувати?',
  secondaryCta: 'Переглянути рецепти',
  imageSrc: '/src/assets/images/editorial_hero_dish_1795555066340.jpg',
  imageAlt:
    'Апетитна домашня страва із запеченим курячим філе, сезонними овочами, томатами чері та свіжою зеленню на керамічній тарілці',
  imageNotes: ['Просто', 'З КБЖУ', 'Під ваш бюджет'],
};

export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    id: 'add-products',
    number: '01',
    title: 'Додай продукти',
    description:
      'Познач овочі, крупи, молочне та спеції, які вже є в холодильнику чи на кухонних поличках.',
    iconName: 'basket',
  },
  {
    id: 'choose-recipe',
    number: '02',
    title: 'Обери рецепт',
    description:
      'Знаходь страви під свій настрій, час приготування, КБЖУ та наявні вдома інгредієнти.',
    iconName: 'search',
  },
  {
    id: 'cook-dish',
    number: '03',
    title: 'Приготуй страву',
    description:
      'Готуй за зрозумілими кроками та точно плануй докупку в улюбленому супермаркеті під бюджет.',
    iconName: 'utensils',
  },
];

export const DEMO_RECIPES: DemoRecipe[] = [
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
    nutrition: { kcal: 245, proteinG: 14, fatG: 11, carbsG: 23 },
    shortDescription:
      'Наваристий, ароматний борщ зі стиглим буряком, капустою, картоплею та свіжим кропом.',
    ingredients: [
      { name: 'Яловичина на кістці', amount: '500 г', pantryId: 'beef' },
      { name: 'Буряк середній', amount: '2 шт.', pantryId: 'beetroot' },
      { name: 'Картопля', amount: '4 шт.', pantryId: 'potato' },
      { name: 'Білоголова капуста', amount: '300 г', pantryId: 'cabbage' },
      { name: 'Морква та цибуля', amount: 'по 1 шт.', pantryId: 'carrot' },
      { name: 'Томатна паста', amount: '2 ст. л.', pantryId: 'tomato_paste' },
      { name: 'Часник, кріп, лавровий лист', amount: 'до смаку', pantryId: 'garlic' },
      { name: 'Сметана для подачі', amount: 'за бажанням', pantryId: 'sour_cream' },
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
    nutrition: { kcal: 165, proteinG: 4, fatG: 6, carbsG: 24 },
    shortDescription:
      'Легка, барвиста страва з ніжних тушкованих овочів у томатному соусі зі свіжою зеленню.',
    ingredients: [
      { name: 'Картопля', amount: '400 г', pantryId: 'potato' },
      { name: 'Кабачок або цукіні', amount: '1 шт.', pantryId: 'zucchini' },
      { name: 'Солодкий перець', amount: '2 шт.', pantryId: 'pepper' },
      { name: 'Морква та цибуля', amount: 'по 1 шт.', pantryId: 'carrot' },
      { name: 'Помідори стиглі', amount: '250 г', pantryId: 'tomato' },
      { name: 'Олія, часник, петрушка', amount: 'до смаку', pantryId: 'oil' },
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
    nutrition: { kcal: 410, proteinG: 21, fatG: 16, carbsG: 45 },
    shortDescription:
      'Розсипчастий рис із соковитим м’ясом, солодкою морквою, зірою та цілим запеченим часником.',
    ingredients: [
      { name: 'Довгозернистий рис', amount: '400 г', pantryId: 'rice' },
      { name: 'Свинина лопатка', amount: '500 г', pantryId: 'pork' },
      { name: 'Морква', amount: '2 великі шт.', pantryId: 'carrot' },
      { name: 'Цибуля ріпчаста', amount: '2 шт.', pantryId: 'onion' },
      { name: 'Голівка часнику', amount: '1 шт.', pantryId: 'garlic' },
      { name: 'Олія та спеції (зіра, куркума)', amount: 'до смаку', pantryId: 'oil' },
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
];

export const WASTE_BANNER_CONTENT = {
  title: 'Менше відходів — більше смаку',
  description:
    'Коли готуєш із того, що вже є вдома, продукти не псуються в холодильнику, вечеря планується швидше, а сімейний бюджет витрачається ощадливіше.',
  ctaLabel: 'Додати свої продукти',
};
