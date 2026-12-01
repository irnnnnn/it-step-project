import legacyRecipes from '@/src/data/legacyRecipes.json';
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

const FEATURED_LAYOUTS = {
  'ukrainian-borscht': { aspectClassName: 'aspect-[3/4]', columnClassName: 'lg:col-span-4' },
  'vegetable-ragout': { aspectClassName: 'aspect-square', columnClassName: 'lg:col-span-4 lg:mt-10' },
  'homemade-plov': { aspectClassName: 'aspect-[16/10]', columnClassName: 'lg:col-span-4 lg:mt-4' },
};

export const DEMO_RECIPES = (legacyRecipes as DemoRecipe[])
  .filter((recipe) => Object.hasOwn(FEATURED_LAYOUTS, recipe.id))
  .map((recipe) => ({
    ...recipe,
    ...FEATURED_LAYOUTS[recipe.id as keyof typeof FEATURED_LAYOUTS],
  }));

export const WASTE_BANNER_CONTENT = {
  title: 'Менше відходів — більше смаку',
  description:
    'Коли готуєш із того, що вже є вдома, продукти не псуються в холодильнику, вечеря планується швидше, а сімейний бюджет витрачається ощадливіше.',
  ctaLabel: 'Додати свої продукти',
};
