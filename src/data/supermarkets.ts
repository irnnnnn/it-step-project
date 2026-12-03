import { buildPriceCatalog, PRICE_SNAPSHOT } from '@/src/data/products';
import type { SupermarketId, SupermarketInfo } from '@/src/types/supermarket';

export const PRICE_SNAPSHOT_CHECKED_ON = PRICE_SNAPSHOT.checkedOn;

export const SUPERMARKETS: SupermarketInfo[] = [
  {
    id: 'atb',
    name: 'АТБ',
    tagline: 'Вигідні базові ціни щодня',
    products: buildPriceCatalog('atb', 0.96, {
      buckwheat: 79.9,
      eggs: 61.9,
      milk: 42.9,
      chicken_fillet: 244.0,
      oil: 76.5,
    }),
  },
  {
    id: 'silpo',
    name: 'Сільпо',
    tagline: 'Свіжі продукти та власна випічка',
    products: buildPriceCatalog('silpo', 1.03, {
      buckwheat: 59.9,
      eggs: 54.9,
      milk: 39.9,
      chicken_fillet: 229.0,
      rye_bread: 38.0,
    }),
  },
  {
    id: 'varus',
    name: 'VARUS',
    tagline: 'Сімейні закупівлі за чесними цінами',
    products: buildPriceCatalog('varus', 1.0, {
      potato: 17.9,
      pasta: 28.9,
    }),
  },
  {
    id: 'fozzy',
    name: 'Fozzy',
    tagline: 'Оптові й дрібнооптові ціни для родини',
    products: buildPriceCatalog('fozzy', 0.94, {
      rice: 54.9,
      pork: 214.0,
    }),
  },
  {
    id: 'tavria',
    name: 'Таврія В',
    tagline: 'Свіжі овочі, м’ясо та домашні товари',
    products: buildPriceCatalog('tavria', 1.01, {
      tomato: 46.5,
      sour_cream: 39.5,
    }),
  },
  {
    id: 'kopiyka',
    name: 'Копійка',
    tagline: 'Зручні покупки поруч із домом',
    products: buildPriceCatalog('kopiyka', 0.99, {
      potato: 16.9,
      carrot: 14.9,
    }),
  },
  {
    id: 'metro',
    name: 'METRO',
    tagline: 'Великі упаковки та вигідний чек',
    products: buildPriceCatalog('metro', 0.93, {
      oil: 74.9,
      chicken_fillet: 224.0,
    }),
  },
];

export function getStoreById(storeId: SupermarketId | null): SupermarketInfo | null {
  if (!storeId) return null;
  return SUPERMARKETS.find((store) => store.id === storeId) ?? null;
}
