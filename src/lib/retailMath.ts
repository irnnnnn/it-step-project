import { isPositiveQuantity } from '@/src/lib/domainValidation';
import { normalizeQuantity, readGroceryPackage } from '@/src/lib/measurementUnits';
import type { RecipeAmount } from '@/src/types/navigation';
import type { SupermarketProduct } from '@/src/types/supermarket';

export function getProductPack(product: SupermarketProduct, forRecipe = false): RecipeAmount | null {
  if (forRecipe && product.package?.basis === 'prepared') return null;
  const amount = product.package?.amount ?? readGroceryPackage(product.unit);
  if (!amount || !isPositiveQuantity(amount.value)) return null;
  if (amount.unit === 'g' || amount.unit === 'ml' || (amount.unit === 'piece' && Number.isInteger(amount.value))) return amount;
  return null;
}

export function multiplyPack(pack: RecipeAmount, quantity: number): RecipeAmount {
  return { ...pack, value: normalizeQuantity(pack.value * quantity) };
}

export function toKopiykas(amountUah: number): number {
  return Math.round(Number((amountUah * 100).toPrecision(15)));
}

export function packCostKopiykas(priceUah: number, quantity: number): number {
  return toKopiykas(priceUah) * quantity;
}

export function roundUah(amountUah: number): number {
  return toKopiykas(amountUah) / 100;
}
