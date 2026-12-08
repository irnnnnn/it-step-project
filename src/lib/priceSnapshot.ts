import { isEntityId, isStorePrice } from '@/src/lib/domainValidation';
import { getIngredient } from '@/src/data/ingredients';
import { isRetailBrandId, type RetailBrandId } from '@/src/data/retailBrands';
import { readGroceryPackage } from '@/src/lib/measurementUnits';
import { PRICE_REGION, type PriceRegionId, type RecordedPrice } from '@/src/data/retailTypes';
import { asRecord } from '@/src/lib/localStorage';
import type { SupermarketId, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';

export type CatalogPrice = Pick<SupermarketProduct, 'name' | 'unit' | 'priceUah'> & {
  url: string;
  brandId?: RetailBrandId;
  checkedOn?: string;
  validThrough?: string;
  regularPriceUah?: number;
  promotionTerms?: string;
  manufacturer?: string;
  currency?: 'UAH';
  reviewNote?: string;
  permissionReference?: string;
  basis?: 'as_sold' | 'prepared';
};

export interface PriceSnapshot {
  region?: PriceRegionId;
  status?: 'verified';
  checkedOn: string;
  stores: Partial<Record<SupermarketId, Record<string, CatalogPrice>>>;
}

const sourceAdapters = {
  atb: ['www.atbmarket.com', /^\/odesa\//, 'retailer', true],
  silpo: ['silpo.ua', /^\/offers\/city\/odesa(?:\/|$)/, 'retailer', true],
  varus: ['varus.ua', /^\/odesa\//, 'retailer', false],
  fozzy: ['gotoshop.ua', /^\/odessa\//, 'aggregator', true],
  tavria: ['zakaz.ua', /^\/uk\/odesa\/.*\/store_tavriav(?:\/|$)/, 'delivery_partner', true],
  kopiyka: ['kopiyka.ua', /^\/catalog\//, 'retailer', false],
  metro: ['zakaz.ua', /^\/uk\/odesa\/.*\/store_metro(?:\/|$)/, 'delivery_partner', true],
} as const;

// A spot observation is a snapshot. An expired or conditional promotion is not a checkout quote.
export const MAX_PRICE_AGE_DAYS = 14;

export function getLocalPriceDate(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: PRICE_REGION.timeZone }).format(date);
}

export function getRecordedPriceStatus(price: RecordedPrice, today: string) {
  if (price.status === 'estimate') return 'estimate';
  if (price.validThrough && price.validThrough < today) return 'expired';
  if (price.asOf > today || Date.parse(today) - Date.parse(price.asOf) > MAX_PRICE_AGE_DAYS * 86_400_000) return 'stale';
  if (price.promotion?.terms) return 'conditional';
  return price.validThrough ? 'promotion' : 'verified';
}

export function getVerifiedPriceSource(storeId: SupermarketId, url: string): Extract<RecordedPrice, { status: 'verified' }>['source'] | null {
  if (!URL.canParse(url)) return null;
  const address = new URL(url);
  const [host, scope, kind] = sourceAdapters[storeId];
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

export function validatePriceSnapshot(raw: unknown, catalogs: readonly SupermarketInfo[], today: string, forImport = false): PriceSnapshot {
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
      const { name, unit, priceUah, url, checkedOn: rowDate, validThrough: promoEnd, basis, status, brandId,
        currency, regularPriceUah, promotionTerms, manufacturer, reviewNote, permissionReference } = asRecord(rawOffer);
      const offerDate = rowDate === undefined ? checkedOn : readDate(rowDate, `${label} checkedOn`);
      const validThrough = promoEnd === undefined ? undefined : readDate(promoEnd, `${label} validThrough`);
      if (offerDate > checkedOn || (validThrough && validThrough < offerDate)) throw new Error(`Invalid verification period for ${label}.`);
      const amount = typeof unit === 'string' ? readGroceryPackage(unit) : null;
      if (typeof name !== 'string' || !name.trim() || name.length > 300 || !amount || typeof unit !== 'string' ||
        (ingredient.measurementUnits && !ingredient.measurementUnits.some((supported) => supported === amount.unit))) {
        throw new Error(`A name and supported pack size are required for ${label}.`);
      }
      if (!isStorePrice(priceUah)) {
        throw new Error(`A positive price in UAH with up to two decimals is required for ${label}.`);
      }
      if (currency !== undefined && currency !== 'UAH') throw new Error(`Invalid currency for ${label}.`);
      if (regularPriceUah !== undefined && (!validThrough || !isStorePrice(regularPriceUah) || regularPriceUah <= priceUah)) {
        throw new Error(`Invalid verified regular price for ${label}.`);
      }
      if (promotionTerms !== undefined && (!validThrough || typeof promotionTerms !== 'string' || !promotionTerms.trim() || promotionTerms.length > 400)) {
        throw new Error(`Invalid promotion terms for ${label}.`);
      }
      if (manufacturer !== undefined && (typeof manufacturer !== 'string' || !manufacturer.trim() || manufacturer.length > 200)) {
        throw new Error(`Invalid manufacturer for ${label}.`);
      }
      if (reviewNote !== undefined && (typeof reviewNote !== 'string' || !reviewNote.trim() || reviewNote.length > 400)) {
        throw new Error(`Invalid review note for ${label}.`);
      }
      if (permissionReference !== undefined && (typeof permissionReference !== 'string' || !permissionReference.trim() || permissionReference.length > 200)) {
        throw new Error(`Invalid source permission reference for ${label}.`);
      }
      if (forImport && sourceAdapters[storeId][3] && !permissionReference) {
        throw new Error(`A source permission reference is required for ${label}.`);
      }
      if (status !== undefined && status !== 'verified') throw new Error(`Only a verified observation can be imported for ${label}.`);
      if (brandId !== undefined && !isRetailBrandId(brandId)) throw new Error(`Unknown brand for ${label}.`);
      if (basis !== undefined && basis !== 'as_sold' && basis !== 'prepared') throw new Error(`Invalid package basis for ${label}.`);
      if (typeof url !== 'string' || !getVerifiedPriceSource(storeId, url)) {
        throw new Error(`An approved HTTPS source for the store is required for ${label}.`);
      }
      offerCount++;
      return [productId, { name: name.normalize('NFC').trim().replaceAll(/\s+/gu, ' '), unit: unit.trim(), priceUah, url, checkedOn: offerDate,
        ...(brandId ? { brandId } : {}), ...(validThrough ? { validThrough } : {}), ...(basis ? { basis } : {}),
        ...(currency ? { currency } : {}), ...(manufacturer ? { manufacturer: manufacturer.trim() } : {}),
        ...(regularPriceUah ? { regularPriceUah } : {}), ...(promotionTerms ? { promotionTerms: promotionTerms.trim() } : {}),
        ...(reviewNote ? { reviewNote: reviewNote.trim() } : {}),
        ...(permissionReference ? { permissionReference: permissionReference.trim() } : {}) }];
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

export function getPriceImportReview(existing: PriceSnapshot, incoming: PriceSnapshot) {
  const pending: string[] = [];
  for (const [id, offers] of Object.entries(incoming.stores)) {
    const previous = existing.stores[id as SupermarketId];
    for (const [ingredientId, row] of Object.entries(offers)) {
      const prior = previous?.[ingredientId];
      if (!prior || row.reviewNote) continue;
      const oldPack = readGroceryPackage(prior.unit);
      const newPack = readGroceryPackage(row.unit);
      if (!oldPack || !newPack) continue;
      const ratio = (row.priceUah / newPack.value) / (prior.priceUah / oldPack.value);
      if (oldPack.unit !== newPack.unit || (row.basis ?? 'as_sold') !== (prior.basis ?? 'as_sold') || ratio > 2.5 || ratio < 0.4) {
        pending.push(`${id}/${ingredientId}`);
      }
    }
  }
  return pending;
}
