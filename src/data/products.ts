import productData from '@/src/data/additionalProducts.json';
import type {
  HomePantryItem,
  ProductCategory,
  SupermarketProduct,
} from '@/src/types/supermarket';

type CatalogProduct = HomePantryItem & Pick<
  SupermarketProduct,
  'unit' | 'priceUah' | 'allergens'
>;

export const ADDITIONAL_PRODUCTS = productData as CatalogProduct[];

const STORE_CATEGORIES: Record<HomePantryItem['category'], Exclude<ProductCategory, 'Усі'>> = {
  meat: 'М’ясо, птиця та риба',
  vegetables: 'Овочі та зелень',
  fruits: 'Фрукти та ягоди',
  bread: 'Хліб та випічка',
  dairy: 'Молочні продукти та яйця',
  pantry: 'Бакалія та крупи',
  seasonings: 'Олії, соуси та спеції',
};

export function additionalStoreProducts(prefix: string, priceMultiplier: number): SupermarketProduct[] {
  return ADDITIONAL_PRODUCTS.map((product) => ({
    id: `${prefix}-${product.id}`,
    name: product.label,
    nameEn: product.labelEn,
    unit: product.unit,
    category: STORE_CATEGORIES[product.category],
    priceUah: Math.round(product.priceUah * priceMultiplier * 10) / 10,
    allergens: product.allergens,
    pantryMatchId: product.id,
  }));
}
