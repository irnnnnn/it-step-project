import type { RetailBrandId } from '@/src/data/retailBrands';
import type { RecipeAmount } from '@/src/types/navigation';
import type { SupermarketId } from '@/src/types/supermarket';

export const PRICE_REGION = { id: 'UA-51-odesa', uk: 'Одеса', en: 'Odesa' } as const;

export interface RetailProduct {
  id: string;
  ingredientId: string;
  storeId: SupermarketId;
  name: string;
  identity: 'catalog' | 'reference';
  brandId?: RetailBrandId;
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
  region: typeof PRICE_REGION.id;
  amountUah: number;
}

export type RecordedPrice = PriceRecord & (
  | { status: 'verified'; asOf: string; validThrough?: string; source: { kind: 'retailer' | 'delivery_partner' | 'aggregator'; url: string } }
  | { status: 'estimate'; asOf: null; source: { kind: 'reference_model'; basePriceUah: number; coefficient: number } }
);
