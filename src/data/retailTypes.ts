import type { RetailBrandId } from '@/src/data/retailBrands';
import type { RecipeAmount } from '@/src/types/navigation';
import type { SupermarketId } from '@/src/types/supermarket';

export const PRICE_REGIONS = {
  'UA-51-odesa': { id: 'UA-51-odesa', uk: 'Одеса', en: 'Odesa', timeZone: 'Europe/Kyiv' },
} as const;
export type PriceRegionId = keyof typeof PRICE_REGIONS;
export const PRICE_REGION = PRICE_REGIONS['UA-51-odesa'];

export interface RetailProduct {
  id: string;
  ingredientId: string;
  storeId: SupermarketId;
  name: string;
  identity: 'catalog' | 'reference';
  brandId?: RetailBrandId;
  manufacturer?: string;
}

export interface RetailPackage {
  id: string;
  productId: string;
  label: string;
  amount: RecipeAmount;
  basis: 'as_sold' | 'prepared';
}

interface PriceRecord {
  packageId: string;
  storeId: SupermarketId;
  region: PriceRegionId;
  amountUah: number;
  currency: 'UAH';
}

export interface Promotion {
  validThrough: string;
  regularPriceUah?: number;
  terms?: string;
}

export type RecordedPrice = PriceRecord & (
  | { status: 'verified'; asOf: string; validThrough?: string; promotion?: Promotion;
      source: { kind: 'retailer' | 'delivery_partner' | 'aggregator'; url: string } }
  | { status: 'estimate'; asOf: null; source: { kind: 'reference_model'; basePriceUah: number; coefficient: number } }
);
