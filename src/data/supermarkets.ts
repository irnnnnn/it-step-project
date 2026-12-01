import { additionalStoreProducts } from '@/src/data/products';
import priceSnapshot from '@/src/data/odesaPrices.json';
import type {
  SupermarketId,
  SupermarketInfo,
  SupermarketProduct,
} from '@/src/types/supermarket';

type CatalogPrice = Pick<SupermarketProduct, 'name' | 'unit' | 'priceUah'> & {
  url: string;
  validThrough?: string;
};

const observedPrices: Partial<Record<SupermarketId, Record<string, CatalogPrice>>> = priceSnapshot.stores;
const todayInOdesa = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date());

/**
 * Ціни з одеських каталогів і довідкові ціни для решти товарів.
 */
function buildPriceCatalog(
  prefix: SupermarketId,
  priceMultiplier: number,
  overrides: Partial<Record<string, { name?: string; price?: number; unit?: string }>> = {}
): SupermarketProduct[] {
  const baseItems: Array<Omit<SupermarketProduct, 'id'>> = [
    // Овочі та зелень
    { name: 'Картопля біла відбірна', unit: '1 кг', category: 'Овочі та зелень', priceUah: 17.5, pantryMatchId: 'potato' },
    { name: 'Буряк столовий', unit: '1 кг', category: 'Овочі та зелень', priceUah: 13.9, pantryMatchId: 'beetroot' },
    { name: 'Морква столова', unit: '1 кг', category: 'Овочі та зелень', priceUah: 15.5, pantryMatchId: 'carrot' },
    { name: 'Цибуля ріпчаста жовта', unit: '1 кг', category: 'Овочі та зелень', priceUah: 15.9, pantryMatchId: 'onion' },
    { name: 'Капуста білоголова', unit: '1 кг', category: 'Овочі та зелень', priceUah: 16.5, pantryMatchId: 'cabbage' },
    { name: 'Помідори тепличні червоні', unit: '500 г', category: 'Овочі та зелень', priceUah: 45.0, pantryMatchId: 'tomato' },
    { name: 'Огірки свіжі тепличні', unit: '500 г', category: 'Овочі та зелень', priceUah: 59.0, pantryMatchId: 'cucumber' },
    { name: 'Кабачки свіжі', unit: '1 кг', category: 'Овочі та зелень', priceUah: 68.0, pantryMatchId: 'zucchini' },
    { name: 'Перець солодкий болгарський', unit: '500 г', category: 'Овочі та зелень', priceUah: 64.0, pantryMatchId: 'pepper' },
    { name: 'Часник свіжий', unit: '150 г', category: 'Овочі та зелень', priceUah: 24.5, pantryMatchId: 'garlic' },
    { name: 'Гарбуз мускатний', unit: '1 кг', category: 'Овочі та зелень', priceUah: 26.0, pantryMatchId: 'pumpkin' },
    { name: 'Кріп і петрушка свіжі', unit: '100 г', category: 'Овочі та зелень', priceUah: 28.0, pantryMatchId: 'herbs' },

    // Фрукти та ягоди
    { name: 'Яблука українські відбірні', unit: '1 кг', category: 'Фрукти та ягоди', priceUah: 34.9, pantryMatchId: 'apples' },
    { name: 'Банани стиглі', unit: '1 кг', category: 'Фрукти та ягоди', priceUah: 64.9, pantryMatchId: 'bananas' },
    { name: 'Лимон свіжий', unit: '250 г', category: 'Фрукти та ягоди', priceUah: 24.5, pantryMatchId: 'lemon' },
    { name: 'Ягоди заморожені (мікс)', unit: '300 г', category: 'Фрукти та ягоди', priceUah: 89.0, pantryMatchId: 'berries' },

    // М’ясо, птиця та риба
    { name: 'Філе куряче охолоджене', unit: '1 кг', category: 'М’ясо, птиця та риба', priceUah: 234.0, pantryMatchId: 'chicken_fillet' },
    { name: 'Стегно куряче без кістки', unit: '1 кг', category: 'М’ясо, птиця та риба', priceUah: 189.0, pantryMatchId: 'chicken_thigh' },
    { name: 'Свинина лопатка без кістки', unit: '1 кг', category: 'М’ясо, птиця та риба', priceUah: 224.0, pantryMatchId: 'pork' },
    { name: 'Яловичина на кістці / ребра', unit: '1 кг', category: 'М’ясо, птиця та риба', priceUah: 298.0, pantryMatchId: 'beef' },
    { name: 'Філе індички охолоджене', unit: '600 г', category: 'М’ясо, птиця та риба', priceUah: 174.0, pantryMatchId: 'turkey' },
    { name: 'Фарш домашній (свинина + яловичина)', unit: '500 г', category: 'М’ясо, птиця та риба', priceUah: 129.0, pantryMatchId: 'minced_meat' },
    { name: 'Бекон / сало до засмажки', unit: '200 г', category: 'М’ясо, птиця та риба', priceUah: 68.0, pantryMatchId: 'bacon_salo' },
    { name: 'Філе хека заморожене', unit: '800 г', category: 'М’ясо, птиця та риба', priceUah: 158.0, allergens: ['fish'], pantryMatchId: 'fish' },

    // Молочні продукти та яйця
    { name: 'Яйця курячі С1', unit: '10 шт.', category: 'Молочні продукти та яйця', priceUah: 61.9, allergens: ['eggs'], pantryMatchId: 'eggs' },
    { name: 'Молоко пастеризоване 2,5%', unit: '900 мл', category: 'Молочні продукти та яйця', priceUah: 43.5, allergens: ['dairy'], pantryMatchId: 'milk' },
    { name: 'Сметана 15%', unit: '350 г', category: 'Молочні продукти та яйця', priceUah: 38.9, allergens: ['dairy'], pantryMatchId: 'sour_cream' },
    { name: 'Сир кисломолочний 9%', unit: '350 г', category: 'Молочні продукти та яйця', priceUah: 64.5, allergens: ['dairy'], pantryMatchId: 'cottage_cheese' },
    { name: 'Сир твердий 45%', unit: '200 г', category: 'Молочні продукти та яйця', priceUah: 52.0, allergens: ['dairy'], pantryMatchId: 'hard_cheese' },
    { name: 'Масло вершкове 82,5%', unit: '180 г', category: 'Молочні продукти та яйця', priceUah: 86.0, allergens: ['dairy'], pantryMatchId: 'butter' },

    // Хліб та випічка
    { name: 'Хліб пшеничний нарізний', unit: '500 г', category: 'Хліб та випічка', priceUah: 28.5, allergens: ['gluten'], pantryMatchId: 'white_bread' },
    { name: 'Хліб житній заварний', unit: '400 г', category: 'Хліб та випічка', priceUah: 32.0, allergens: ['gluten'], pantryMatchId: 'rye_bread' },
    { name: 'Лаваш вірменський тонкий', unit: '240 г', category: 'Хліб та випічка', priceUah: 29.5, allergens: ['gluten'], pantryMatchId: 'lavash' },

    // Бакалія та крупи
    { name: 'Рис довгозернистий', unit: '1 кг', category: 'Бакалія та крупи', priceUah: 58.5, pantryMatchId: 'rice' },
    { name: 'Крупа гречана ядриця', unit: '1 кг', category: 'Бакалія та крупи', priceUah: 69.9, pantryMatchId: 'buckwheat' },
    { name: 'Макарони з твердих сортів', unit: '500 г', category: 'Бакалія та крупи', priceUah: 29.5, allergens: ['gluten'], pantryMatchId: 'pasta' },
    { name: 'Борошно пшеничне в/ґ', unit: '1 кг', category: 'Бакалія та крупи', priceUah: 27.5, allergens: ['gluten'], pantryMatchId: 'flour' },

    // Олії, соуси та спеції
    { name: 'Олія соняшникова рафінована', unit: '850 мл', category: 'Олії, соуси та спеції', priceUah: 79.9, pantryMatchId: 'oil' },
    { name: 'Томатна паста 25%', unit: '480 г', category: 'Олії, соуси та спеції', priceUah: 58.5, pantryMatchId: 'tomato_paste' },
  ];

  const currentProducts = baseItems.map((item, idx) => {
    const custom = overrides[item.pantryMatchId];
    const rawPrice = custom?.price ?? item.priceUah * priceMultiplier;
    const roundedPrice = Math.round(rawPrice * 10) / 10;

    return {
      ...item,
      id: `${prefix}-${idx + 1}`,
      name: custom?.name ?? item.name,
      unit: custom?.unit ?? item.unit,
      priceUah: roundedPrice,
    };
  });

  const storePrices = observedPrices[prefix];
  return [...currentProducts, ...additionalStoreProducts(prefix, priceMultiplier)].map((product) => {
    const observed = storePrices?.[product.pantryMatchId];
    if (!observed || (observed.validThrough && observed.validThrough < todayInOdesa)) {
      return product;
    }

    return {
      ...product,
      name: observed.name,
      unit: observed.unit,
      priceUah: observed.priceUah,
      priceSource: {
        checkedOn: priceSnapshot.checkedOn,
        url: observed.url,
        offerName: observed.name,
        validThrough: observed.validThrough,
      },
    };
  });
}

export const SUPERMARKETS: SupermarketInfo[] = [
  {
    id: 'atb',
    name: 'АТБ',
    tagline: 'Вигідні базові ціни щодня',
    products: buildPriceCatalog('atb', 0.96, {
      buckwheat: { name: 'Гречка «Розумний вибір»', price: 79.9 },
      eggs: { name: 'Яйця «Своя лінія» С1', price: 61.9 },
      milk: { name: 'Молоко «Щоденний збір» 2,5%', price: 42.9 },
      chicken_fillet: { name: 'Філе куряче охолоджене', price: 244.0 },
      oil: { name: 'Олія «Своя лінія» рафінована', price: 76.5 },
    }),
  },
  {
    id: 'silpo',
    name: 'Сільпо',
    tagline: 'Свіжі продукти та власна випічка',
    products: buildPriceCatalog('silpo', 1.03, {
      buckwheat: { name: 'Крупа гречана «Премія»', price: 59.9 },
      eggs: { name: 'Яйця С1 «Від доброї курки»', price: 54.9 },
      milk: { name: 'Молоко «Премія» 2,5%', price: 39.9 },
      chicken_fillet: { name: 'Філе куряче «Наша Ряба»', price: 229.0 },
      rye_bread: { name: 'Хліб житній з «Лавки Традицій»', price: 38.0 },
    }),
  },
  {
    id: 'varus',
    name: 'VARUS',
    tagline: 'Сімейні закупівлі за чесними цінами',
    products: buildPriceCatalog('varus', 1.0, {
      potato: { name: 'Картопля українська мита', price: 17.9 },
      pasta: { name: 'Макарони «Varto» тверді сорти', price: 28.9 },
    }),
  },
  {
    id: 'fozzy',
    name: 'Fozzy',
    tagline: 'Оптові й дрібнооптові ціни для родини',
    products: buildPriceCatalog('fozzy', 0.94, {
      rice: { name: 'Рис довгозернистий Fozzy', price: 54.9 },
      pork: { name: 'Свинина лопатка охолоджена', price: 214.0 },
    }),
  },
  {
    id: 'tavria',
    name: 'Таврія В',
    tagline: 'Свіжі овочі, м’ясо та домашні товари',
    products: buildPriceCatalog('tavria', 1.01, {
      tomato: { name: 'Помідори салатні свіжі', price: 46.5 },
      sour_cream: { name: 'Сметана 15% фермерська', price: 39.5 },
    }),
  },
  {
    id: 'kopiyka',
    name: 'Копійка',
    tagline: 'Зручні покупки поруч із домом',
    products: buildPriceCatalog('kopiyka', 0.99, {
      potato: { name: 'Картопля столова', price: 16.9 },
      carrot: { name: 'Морква свіжа', price: 14.9 },
    }),
  },
  {
    id: 'metro',
    name: 'METRO',
    tagline: 'Великі упаковки та вигідний чек',
    products: buildPriceCatalog('metro', 0.93, {
      oil: { name: 'Олія соняшникова Metro Chef', price: 74.9 },
      chicken_fillet: { name: 'Філе куряче Metro Chef', price: 224.0 },
      cheese: { name: 'Сир твердий «Гауда» 45%', price: 49.5 },
    }),
  },
];

export function getStoreById(storeId: SupermarketId | null): SupermarketInfo | null {
  if (!storeId) return null;
  return SUPERMARKETS.find((store) => store.id === storeId) ?? null;
}

export function getStoreProductByPantryId(
  store: SupermarketInfo | null,
  pantryId: string
): SupermarketProduct | undefined {
  if (!store) return undefined;
  return store.products.find((product) => product.pantryMatchId === pantryId);
}
