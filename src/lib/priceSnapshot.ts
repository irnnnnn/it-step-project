import { isEntityId, isStorePrice } from '@/src/lib/domainValidation';
import { getIngredient } from '@/src/data/ingredients';
import { isRetailBrandId, type RetailBrandId } from '@/src/data/retailBrands';
import { readGroceryPackage } from '@/src/lib/measurementUnits';
import { PRICE_REGION, type RecordedPrice } from '@/src/data/retailTypes';
import { asRecord } from '@/src/lib/localStorage';
import type { SupermarketId, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';

export type CatalogPrice = Pick<SupermarketProduct, 'name' | 'unit' | 'priceUah'> & {
  url: string;
  brandId?: RetailBrandId;
  checkedOn?: string;
  validThrough?: string;
  basis?: 'as_sold' | 'prepared';
};

export interface PriceSnapshot {
  region?: typeof PRICE_REGION.id;
  status?: 'verified';
  checkedOn: string;
  stores: Partial<Record<SupermarketId, Record<string, CatalogPrice>>>;
}

const priceHosts = {
  atb: ['www.atbmarket.com', /^\/odesa\//, 'retailer'],
  silpo: ['silpo.ua', /^\//, 'retailer'],
  varus: ['varus.ua', /^\/odesa\//, 'retailer'],
  fozzy: ['gotoshop.ua', /^\/odessa\//, 'aggregator'],
  tavria: ['zakaz.ua', /^\/uk\/odesa\/.*\/store_tavriav(?:\/|$)/, 'delivery_partner'],
  kopiyka: ['kopiyka.ua', /^\//, 'retailer'],
  metro: ['zakaz.ua', /^\/uk\/odesa\/.*\/store_metro(?:\/|$)/, 'delivery_partner'],
} as const;

export function getVerifiedPriceSource(storeId: SupermarketId, url: string): Extract<RecordedPrice, { status: 'verified' }>['source'] | null {
  if (!URL.canParse(url)) return null;
  const address = new URL(url);
  const [host, scope, kind] = priceHosts[storeId];
  if (address.protocol !== 'https:' || address.username || address.password || address.hostname !== host || address.port ||
    !scope.test(address.pathname)) return null;
  return { kind, url };
}

function readDate(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label} must be a YYYY-MM-DD date.`);
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new Error(`${label} is not a calendar date.`);
  return value;
}

export function validatePriceSnapshot(raw: unknown, catalogs: readonly SupermarketInfo[], today: string): PriceSnapshot {
  const snapshot = asRecord(raw);
  if (snapshot.status !== undefined && snapshot.status !== 'verified') throw new Error('Only verified price observations can be imported.');
  if (snapshot.region !== undefined && snapshot.region !== PRICE_REGION.id) throw new Error('Unsupported price region.');
  const checkedOn = readDate(snapshot.checkedOn, 'checkedOn');
  if (checkedOn > today) throw new Error('checkedOn cannot be in the future.');
  const known = new Set(catalogs.map(({ id }) => id));
  const stores: PriceSnapshot['stores'] = {};
  let offerCount = 0;
  for (const [id, rawOffers] of Object.entries(asRecord(snapshot.stores))) {
    const storeId = id as SupermarketId;
    if (!known.has(storeId)) throw new Error(`Unknown store ${id}.`);
    const offers = Object.entries(asRecord(rawOffers));
    if (!offers.length) throw new Error(`No prices provided for ${id}.`);
    stores[storeId] = Object.fromEntries(offers.map(([productId, rawOffer]) => {
      const label = `${id}/${productId}`;
      const ingredient = getIngredient(productId);
      if (!isEntityId(productId) || !ingredient || ingredient.kind) throw new Error(`Unknown product ${label}.`);
      const { name, unit, priceUah, url, checkedOn: rowDate, validThrough: promoEnd, basis, status, brandId } = asRecord(rawOffer);
      const offerDate = rowDate === undefined ? checkedOn : readDate(rowDate, `${label} checkedOn`);
      const validThrough = promoEnd === undefined ? undefined : readDate(promoEnd, `${label} validThrough`);
      if (offerDate > checkedOn || (validThrough && validThrough < offerDate)) throw new Error(`Invalid verification period for ${label}.`);
      if (typeof name !== 'string' || !name.trim() || typeof unit !== 'string' || !readGroceryPackage(unit)) {
        throw new Error(`A name and supported pack size are required for ${label}.`);
      }
      if (!isStorePrice(priceUah)) {
        throw new Error(`A positive price in UAH with up to two decimals is required for ${label}.`);
      }
      if (status !== undefined && status !== 'verified') throw new Error(`Only a verified observation can be imported for ${label}.`);
      if (brandId !== undefined && !isRetailBrandId(brandId)) throw new Error(`Unknown brand for ${label}.`);
      if (basis !== undefined && basis !== 'as_sold' && basis !== 'prepared') throw new Error(`Invalid package basis for ${label}.`);
      if (typeof url !== 'string' || !getVerifiedPriceSource(storeId, url)) {
        throw new Error(`An approved HTTPS source for the store is required for ${label}.`);
      }
      offerCount++;
      return [productId, { name, unit, priceUah, url, checkedOn: offerDate, ...(brandId ? { brandId } : {}), ...(validThrough ? { validThrough } : {}), ...(basis ? { basis } : {}) }];
    }));
  }
  if (!offerCount) throw new Error('The file must contain at least one price.');
  return { region: PRICE_REGION.id, status: 'verified', checkedOn, stores };
}

export function mergePriceSnapshots(existing: PriceSnapshot, incoming: PriceSnapshot): PriceSnapshot {
  if ((existing.region ?? PRICE_REGION.id) !== (incoming.region ?? PRICE_REGION.id)) throw new Error('Cannot merge different price regions.');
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
  return { region: PRICE_REGION.id, status: 'verified', checkedOn, stores };
}
