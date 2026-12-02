import { ADDITIONAL_PRODUCTS } from '@/src/data/products';
import type {
  AllergenOption,
  DietStyleOption,
  DislikedFoodOption,
  HomePantryCategory,
  HomePantryItem,
  KitchenAppliance,
  MealOption,
  RecipeVibeOption,
  WeekDayOption,
} from '@/src/types/supermarket';

export const PLANNER_STEPS = [
  { id: 'supermarket', ukTitle: 'Вибір супермаркету', enTitle: 'Choose supermarket' },
  { id: 'diners', ukTitle: 'Хто буде їсти', enTitle: 'Who is eating' },
  { id: 'schedule', ukTitle: 'Прийоми їжі та дні', enTitle: 'Meals & week days' },
  { id: 'kitchen', ukTitle: 'Техніка на кухні', enTitle: 'Kitchen appliances' },
  { id: 'diet', ukTitle: 'Стиль харчування', enTitle: 'Eating style' },
  { id: 'vibes', ukTitle: 'Вподобання страв', enTitle: 'Recipe vibe' },
  { id: 'allergies', ukTitle: 'Алергени', enTitle: 'Allergies' },
  { id: 'dislikes', ukTitle: 'Нелюблені продукти', enTitle: 'Disliked foods' },
  { id: 'pantry', ukTitle: 'Продукти вдома', enTitle: 'Home pantry' },
  { id: 'budget', ukTitle: 'Бюджет на тиждень', enTitle: 'Weekly budget' },
  { id: 'summary', ukTitle: 'Рецепти та список покупок', enTitle: 'Recipes & shopping list' },
] as const;

export type PlannerStepId = typeof PLANNER_STEPS[number]['id'];
export const MAX_DINERS_PER_GROUP = 12;
export const BUDGET_MIN = 1500;
export const BUDGET_MAX = 15000;

export const MEAL_OPTIONS: MealOption[] = [
  {
    id: 'breakfast',
    label: 'Сніданок',
    description: 'Швидкі й поживні страви для легкого ранку',
  },
  {
    id: 'lunch',
    label: 'Обід',
    description: 'Перші страви, гарніри та ситні домашні обіди',
  },
  {
    id: 'dinner',
    label: 'Вечеря',
    description: 'Затишні та збалансовані страви наприкінці дня',
  },
  {
    id: 'snack',
    label: 'Перекус',
    description: 'Легкі ідеї між основними прийомами їжі',
  },
];

export const WEEK_DAYS: WeekDayOption[] = [
  { id: 'mon', shortLabel: 'Пн', fullLabel: 'Понеділок' },
  { id: 'tue', shortLabel: 'Вт', fullLabel: 'Вівторок' },
  { id: 'wed', shortLabel: 'Ср', fullLabel: 'Середа' },
  { id: 'thu', shortLabel: 'Чт', fullLabel: 'Четвер' },
  { id: 'fri', shortLabel: 'Пт', fullLabel: 'П’ятниця' },
  { id: 'sat', shortLabel: 'Сб', fullLabel: 'Субота' },
  { id: 'sun', shortLabel: 'Нд', fullLabel: 'Неділя' },
];

export const KITCHEN_APPLIANCES: KitchenAppliance[] = [
  {
    id: 'stove',
    name: 'Плита',
    description: 'Для варіння супів, каш, тушкування рагу та смаження',
    imageSrc: '/src/assets/images/appliance_stove_1795804073216.jpg',
    imageAlt: 'Сучасна кухонна плита на світлій дерев’яній стільниці з каструлею',
  },
  {
    id: 'oven',
    name: 'Духовка',
    description: 'Для запікання м’яса, риби, овочів і домашньої випічки',
    imageSrc: '/src/assets/images/appliance_oven_1795804072934.jpg',
    imageAlt: 'Вбудована кухонна духова шафа зі скляними дверцятами та теплим світлом',
  },
  {
    id: 'microwave',
    name: 'Мікрохвильовка',
    description: 'Для швидкого підігріву, розморожування та експрес-страв',
    imageSrc: '/src/assets/images/appliance_microwave_1795804073644.jpg',
    imageAlt: 'Мінімалістична біла мікрохвильова піч на дерев’яному кухонному столі',
  },
  {
    id: 'airfryer',
    name: 'Аерогриль',
    description: 'Для хрусткої скоринки з мінімумом олії за лічені хвилини',
    imageSrc: '/src/assets/images/appliance_airfryer_1795804073764.jpg',
    imageAlt: 'Сучасний аерогриль на світлій кам’яній стільниці біля гілочки розмарину',
  },
  {
    id: 'blender',
    name: 'Блендер',
    description: 'Для крем-супів, ніжних соусів, пюре та свіжих смузі',
    imageSrc: '/src/assets/images/appliance_blender_1795804073878.jpg',
    imageAlt: 'Скляний стаціонарний блендер поруч зі свіжою зеленню та томатами',
  },
  {
    id: 'multicooker',
    name: 'Мультиварка',
    description: 'Для розсипчастого плову, каш і томління без зайвого контролю',
    imageSrc: '/src/assets/images/appliance_multicooker_1795804075056.jpg',
    imageAlt: 'Світла мультиварка зі скляною кришкою та овочами на дерев’яній кухні',
  },
  {
    id: 'grill',
    name: 'Гриль на вугіллі',
    description: 'Для страв, що готуються на решітці над розжареним вугіллям',
    imageSrc: '',
    imageAlt: '',
  },
  {
    id: 'waffle_iron',
    name: 'Вафельниця',
    description: 'Для випікання бельгійських вафель',
    imageSrc: '',
    imageAlt: '',
  },
];

export const DIET_STYLES: DietStyleOption[] = [
  {
    id: 'no_limits',
    label: 'Без обмежень',
    description: 'Звична домашня їжа без дієтичних рамок',
  },
  {
    id: 'keto',
    label: 'Кето дієта',
    description: 'Мінімум вуглеводів, акцент на білки та корисні жири',
  },
  {
    id: 'vegan',
    label: 'Веган',
    description: 'Лише рослинні продукти без м’яса, риби, молока й яєць',
  },
  {
    id: 'vegetarian',
    label: 'Вегетаріанська дієта',
    description: 'Без м’яса та риби, але з яйцями й молочними продуктами',
  },
  {
    id: 'high_protein',
    label: 'Добір білка',
    description: 'Страви з високим вмістом білка для сили й тривалої ситості',
  },
  {
    id: 'fasting',
    label: 'Пісне меню',
    description: 'Ситні рослинні страви без скоромних продуктів',
  },
  {
    id: 'gluten_free',
    label: 'Без глютену',
    description: 'Без пшеничного борошна, звичайних макаронів і глютену',
  },
  {
    id: 'balanced',
    label: 'Легке щоденне',
    description: 'Збалансовані страви зі звичних продуктів на щодень',
  },
];

export const RECIPE_VIBES: RecipeVibeOption[] = [
  {
    id: 'quick_simple',
    label: 'Швидко і просто',
    description: 'Рецепти до 25–30 хвилин із зрозумілих кроків без складних технік',
  },
  {
    id: 'home_classic',
    label: 'Домашня класика',
    description: 'Улюблені наваристі й душевні страви, як у мами вдома',
  },
  {
    id: 'fresh_veggies',
    label: 'Свіжа їжа',
    description: 'Більше яскравих овочів, сезонної зелені та легкості на тарілці',
  },
  {
    id: 'one_pan',
    label: 'Одна сковорода',
    description: 'Уся страва готується в одному посуді без зайвого миття після вечері',
  },
];

export const MAJOR_ALLERGENS: AllergenOption[] = [
  { id: 'gluten', label: 'Глютен', hint: 'Пшениця, жито, ячмінь' },
  { id: 'dairy', label: 'Молочні продукти', hint: 'Молоко, сир, сметана' },
  { id: 'eggs', label: 'Яйця', hint: 'Курячі та перепелині яйця' },
  { id: 'fish', label: 'Риба', hint: 'Будь-які види риби' },
  { id: 'shellfish', label: 'Морепродукти', hint: 'Креветки, мідії, кальмари' },
  { id: 'peanuts', label: 'Арахіс', hint: 'Арахіс та паста з нього' },
  { id: 'tree_nuts', label: 'Горіхи', hint: 'Волоський, мигдаль, фундук' },
  { id: 'soy', label: 'Соя', hint: 'Соєвий соус, тофу' },
  { id: 'sesame', label: 'Кунжут', hint: 'Насіння та кунжутна олія' },
  { id: 'mustard', label: 'Гірчиця', hint: 'Зерна та соуси з гірчиці' },
  { id: 'celery', label: 'Селера', hint: 'Корінь і стебло селери' },
  { id: 'honey', label: 'Мед', hint: 'Продукти бджільництва' },
];

export const COMMON_DISLIKES: DislikedFoodOption[] = [
  { id: 'onion', label: 'Цибуля' },
  { id: 'garlic', label: 'Часник' },
  { id: 'cilantro', label: 'Кінза' },
  { id: 'mushrooms', label: 'Гриби' },
  { id: 'eggplant', label: 'Баклажани' },
  { id: 'zucchini', label: 'Кабачки' },
  { id: 'olives', label: 'Оливки та маслини' },
  { id: 'bell_pepper', label: 'Солодкий перець' },
  { id: 'liver', label: 'Печінка' },
  { id: 'pork_fat', label: 'Сало та жирне м’ясо' },
  { id: 'broccoli', label: 'Броколі' },
  { id: 'beetroot', label: 'Буряк' },
  { id: 'chili', label: 'Гострий перець' },
  { id: 'raisins', label: 'Родзинки' },
];

export const HOME_PANTRY_CATEGORIES: HomePantryCategory[] = [
  { id: 'meat', label: 'М’ясо, птиця та риба' },
  { id: 'vegetables', label: 'Овочі та зелень' },
  { id: 'fruits', label: 'Фрукти та ягоди' },
  { id: 'bread', label: 'Хліб та випічка' },
  { id: 'dairy', label: 'Молочні продукти та яйця' },
  { id: 'pantry', label: 'Крупи, макарони та бакалія' },
  { id: 'seasonings', label: 'Олії, соуси та спеції' },
];

export const HOME_PANTRY_ITEMS: HomePantryItem[] = [
  // М'ясо, птиця та риба (всі види)
  { id: 'chicken_fillet', label: 'Куряче філе', category: 'meat' },
  { id: 'chicken_thigh', label: 'Куряче стегно / гомілка', category: 'meat' },
  { id: 'pork', label: 'Свинина', category: 'meat' },
  { id: 'beef', label: 'Яловичина', category: 'meat' },
  { id: 'turkey', label: 'Індичка', category: 'meat' },
  { id: 'minced_meat', label: 'Фарш', category: 'meat' },
  { id: 'bacon_salo', label: 'Сало / бекон', category: 'meat' },
  { id: 'fish', label: 'Риба', category: 'meat' },

  // Овочі та зелень
  { id: 'potato', label: 'Картопля', category: 'vegetables' },
  { id: 'carrot', label: 'Морква', category: 'vegetables' },
  { id: 'onion', label: 'Цибуля', category: 'vegetables' },
  { id: 'beetroot', label: 'Буряк', category: 'vegetables' },
  { id: 'cabbage', label: 'Капуста', category: 'vegetables' },
  { id: 'tomato', label: 'Помідори', category: 'vegetables' },
  { id: 'cucumber', label: 'Огірки', category: 'vegetables' },
  { id: 'zucchini', label: 'Кабачок', category: 'vegetables' },
  { id: 'pepper', label: 'Солодкий перець', category: 'vegetables' },
  { id: 'garlic', label: 'Часник', category: 'vegetables' },
  { id: 'pumpkin', label: 'Гарбуз', category: 'vegetables' },
  { id: 'herbs', label: 'Кріп і петрушка', category: 'vegetables' },

  // Фрукти та ягоди
  { id: 'apples', label: 'Яблука', category: 'fruits' },
  { id: 'bananas', label: 'Банани', category: 'fruits' },
  { id: 'lemon', label: 'Лимон', category: 'fruits' },
  { id: 'berries', label: 'Ягоди (свіжі або заморожені)', category: 'fruits' },

  // Хліб та випічка
  { id: 'white_bread', label: 'Хліб пшеничний', category: 'bread' },
  { id: 'rye_bread', label: 'Житній хліб', category: 'bread' },
  { id: 'lavash', label: 'Лаваш', category: 'bread' },

  // Молочні продукти та яйця
  { id: 'eggs', label: 'Яйця', category: 'dairy' },
  { id: 'milk', label: 'Молоко', category: 'dairy' },
  { id: 'sour_cream', label: 'Сметана', category: 'dairy' },
  { id: 'cottage_cheese', label: 'Кисломолочний сир', category: 'dairy' },
  { id: 'hard_cheese', label: 'Твердий сир', category: 'dairy' },
  { id: 'butter', label: 'Вершкове масло', category: 'dairy' },

  // Крупи, макарони та бакалія
  { id: 'rice', label: 'Рис', category: 'pantry' },
  { id: 'buckwheat', label: 'Гречка', category: 'pantry' },
  { id: 'pasta', label: 'Макарони', category: 'pantry' },
  { id: 'flour', label: 'Борошно', category: 'pantry' },
  { id: 'oil', label: 'Олія соняшникова', category: 'seasonings' },
  { id: 'tomato_paste', label: 'Томатна паста', category: 'seasonings' },
  ...ADDITIONAL_PRODUCTS,
];
