import { readGroceryPackage } from '@/src/lib/groceryRequirements';
import { asRecord } from '@/src/lib/localStorage';
import type { SupermarketId, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';

export type CatalogPrice = Pick<SupermarketProduct, 'name' | 'unit' | 'priceUah'> & {
  url: string;
  checkedOn?: string;
  validThrough?: string;
};

export interface PriceSnapshot {
  checkedOn: string;
  stores: Partial<Record<SupermarketId, Record<string, CatalogPrice>>>;
}

function readDate(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label} must be a YYYY-MM-DD date.`);
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new Error(`${label} is not a calendar date.`);
  return value;
}

export function validatePriceSnapshot(raw: unknown, catalogs: readonly SupermarketInfo[], today: string): PriceSnapshot {
  const snapshot = asRecord(raw);
  const checkedOn = readDate(snapshot.checkedOn, 'checkedOn');
  if (checkedOn > today) throw new Error('checkedOn cannot be in the future.');
  const known = new Map(catalogs.map((store) => [store.id, new Set(store.products.map((product) => product.pantryMatchId))]));
  const stores: PriceSnapshot['stores'] = {};
  let offerCount = 0;
  for (const [id, rawOffers] of Object.entries(asRecord(snapshot.stores))) {
    const storeId = id as SupermarketId;
    const validProducts = known.get(storeId);
    if (!validProducts) throw new Error(`Unknown store ${id}.`);
    const offers = Object.entries(asRecord(rawOffers));
    if (!offers.length) throw new Error(`No prices provided for ${id}.`);
    stores[storeId] = Object.fromEntries(offers.map(([productId, rawOffer]) => {
      const label = `${id}/${productId}`;
      if (!validProducts.has(productId)) throw new Error(`Unknown product ${label}.`);
      const { name, unit, priceUah, url, checkedOn: rowDate, validThrough: promoEnd } = asRecord(rawOffer);
      const offerDate = rowDate === undefined ? checkedOn : readDate(rowDate, `${label} checkedOn`);
      const validThrough = promoEnd === undefined ? undefined : readDate(promoEnd, `${label} validThrough`);
      if (offerDate > checkedOn || (validThrough && validThrough < offerDate)) throw new Error(`Invalid verification period for ${label}.`);
      if (typeof name !== 'string' || !name.trim() || typeof unit !== 'string' || !readGroceryPackage(unit)) {
        throw new Error(`A name and supported pack size are required for ${label}.`);
      }
      if (typeof priceUah !== 'number' || !Number.isFinite(priceUah) || priceUah <= 0 ||
        Math.abs(Math.round(priceUah * 100) - priceUah * 100) > 1e-6) {
        throw new Error(`A positive price in UAH with up to two decimals is required for ${label}.`);
      }
      if (typeof url !== 'string' || !URL.canParse(url) || new URL(url).protocol !== 'https:') {
        throw new Error(`An HTTPS source is required for ${label}.`);
      }
      offerCount++;
      return [productId, { name, unit, priceUah, url, checkedOn: offerDate, ...(validThrough ? { validThrough } : {}) }];
    }));
  }
  if (!offerCount) throw new Error('The file must contain at least one price.');
  return { checkedOn, stores };
}

export function mergePriceSnapshots(existing: PriceSnapshot, incoming: PriceSnapshot): PriceSnapshot {
  const stores: PriceSnapshot['stores'] = {};
  for (const snapshot of [existing, incoming]) {
    for (const [id, products] of Object.entries(snapshot.stores)) {
      const store = stores[id as SupermarketId] ??= {};
      for (const [productId, offer] of Object.entries(products)) {
        const checkedOn = offer.checkedOn ?? snapshot.checkedOn;
        const previous = store[productId];
        if (previous?.checkedOn && previous.checkedOn > checkedOn) throw new Error(`Older verification date for ${id}/${productId}.`);
        store[productId] = { ...offer, checkedOn };
      }
    }
  }
  const checkedOn = Object.values(stores).flatMap((store) => Object.values(store))
    .reduce((date, row) => row.checkedOn && row.checkedOn > date ? row.checkedOn : date, '');
  return { checkedOn, stores };
}
