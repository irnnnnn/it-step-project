import { getIngredient } from '@/src/data/ingredients';
import priceSnapshot from '@/src/data/odesaPrices.json';
import seeds from '@/src/data/productReferenceSeeds.json';
import { PRICE_REGION, type RecordedPrice, type RetailPackage, type RetailProduct } from '@/src/data/retailTypes';
import { readGroceryPackage } from '@/src/lib/measurementUnits';
import { getLocalPriceDate, getRecordedPriceStatus, getVerifiedPriceSource, type PriceSnapshot } from '@/src/lib/priceSnapshot';
import type { HomePantryItem, ProductCategory, SupermarketId, SupermarketProduct } from '@/src/types/supermarket';

export const PRODUCT_REFERENCE_SEEDS = seeds;
export const PRICE_SNAPSHOT: PriceSnapshot = priceSnapshot as PriceSnapshot;

const STORE_CATEGORIES: Record<HomePantryItem['category'], Exclude<ProductCategory, 'Усі'>> = {
  meat: 'М’ясо, птиця та риба',
  vegetables: 'Овочі та зелень',
  fruits: 'Фрукти та ягоди',
  bread: 'Хліб та випічка',
  dairy: 'Молочні продукти та яйця',
  pantry: 'Бакалія та крупи',
  seasonings: 'Олії, соуси та спеції',
};

type PriceEntry = { product: RetailProduct; package: RetailPackage; price: RecordedPrice };

function makePackage(productId: string, label: string, basis: RetailPackage['basis']): RetailPackage {
  const amount = readGroceryPackage(label);
  if (!amount) throw new Error(`Unsupported package for ${productId} (${label}).`);
  return { id: `${productId}/${basis}/${amount.value}${amount.unit}`, productId, label, amount, basis };
}

export function getRecordedOffers(storeId: SupermarketId): Map<string, PriceEntry> {
  return new Map(Object.entries(PRICE_SNAPSHOT.stores[storeId] ?? {}).flatMap(([ingredientId, row]) => {
    const source = getVerifiedPriceSource(storeId, row.url);
    if (!source) return [];
    // Use the listing title and source because category pages can list multiple distinct items.
    const id = `${storeId}/catalog/${ingredientId}/${encodeURIComponent(row.name)}`;
    const product: RetailProduct = { id, ingredientId, storeId, name: row.name, identity: 'catalog',
      ...(row.brandId ? { brandId: row.brandId } : {}), ...(row.manufacturer ? { manufacturer: row.manufacturer } : {}) };
    const pack = makePackage(id, row.unit, row.basis ?? 'as_sold');
    const price: RecordedPrice = {
      packageId: pack.id, storeId, region: PRICE_SNAPSHOT.region ?? PRICE_REGION.id, amountUah: row.priceUah, currency: 'UAH',
      status: 'verified', asOf: row.checkedOn ?? PRICE_SNAPSHOT.checkedOn, validThrough: row.validThrough, source,
      ...(row.validThrough && { promotion: { validThrough: row.validThrough, regularPriceUah: row.regularPriceUah, terms: row.promotionTerms } }),
    };
    return [[ingredientId, { product, package: pack, price }]];
  }));
}

function projectPriceEntry(legacySlot: string, entry: PriceEntry): SupermarketProduct {
  const { product, package: pack, price } = entry;
  const ingredient = getIngredient(product.ingredientId);
  if (!ingredient || ingredient.kind) throw new Error(`Missing retail ingredient ${product.ingredientId}.`);
  return {
    id: `${product.storeId}-${legacySlot}`, retailProduct: product, package: pack, price,
    name: product.name, nameEn: ingredient.labelEn,
    unit: pack.label, priceUah: price.amountUah, category: STORE_CATEGORIES[ingredient.category], allergens: ingredient.allergens,
    pantryMatchId: ingredient.id,
    ...(price.status === 'verified' && { priceSource: {
      checkedOn: price.asOf, region: price.region, url: price.source.url, offerName: product.name, validThrough: price.validThrough,
      promotion: price.promotion, manufacturer: product.manufacturer,
    } }),
  };
}

export function buildPriceCatalog(
  storeId: SupermarketId,
  coefficient: number,
  overrides: Partial<Record<string, number>> = {},
  today = getLocalPriceDate(),
): SupermarketProduct[] {
  const offers = getRecordedOffers(storeId);
  const active = new Map([...offers].filter(([, { price }]) => {
    const status = getRecordedPriceStatus(price, today);
    return status === 'verified' || status === 'promotion';
  }));
  const referenced = PRODUCT_REFERENCE_SEEDS.map(({ ingredientId, legacySlot, unit, priceUah }) => {
    const recorded = active.get(ingredientId);
    if (recorded) {
      active.delete(ingredientId);
      return projectPriceEntry(legacySlot, recorded);
    }
    const ingredient = getIngredient(ingredientId);
    if (!ingredient) throw new Error(`Missing reference ingredient ${ingredientId}.`);
    const product: RetailProduct = {
      id: `${storeId}/reference/${ingredientId}`, storeId, ingredientId, name: ingredient.label, identity: 'reference',
    };
    const pack = makePackage(product.id, unit, 'as_sold');
    const localCoefficient = overrides[ingredientId] === undefined ? coefficient : 1;
    const basePriceUah = overrides[ingredientId] ?? priceUah;
    const price: RecordedPrice = {
      packageId: pack.id, storeId, region: PRICE_REGION.id, status: 'estimate', currency: 'UAH',
      amountUah: Math.round(basePriceUah * localCoefficient * 10) / 10, asOf: null,
      source: { kind: 'reference_model', basePriceUah, coefficient: localCoefficient },
    };
    const previous = offers.get(ingredientId)?.price;
    return { ...projectPriceEntry(legacySlot, { product, package: pack, price }),
      ...(previous?.status === 'verified' && { lastRecordedPrice: previous }) };
  });
  return [...referenced, ...[...active].map(([ingredientId, offer]) => projectPriceEntry(ingredientId, offer))];
}
