import { canonicalIngredientId, getIngredient } from '@/src/data/ingredients';
import type { AppLanguage } from '@/src/context/SettingsContext';
import { normalizeQuantity, normalizeRecipeAmount, normalizeStock, quantityShortage, requiredPackCount } from '@/src/lib/measurementUnits';
import type { PantryStock } from '@/src/data/pantryStock';
import type { RecipeSummary, RecipeAmount, RecipeUnit } from '@/src/types/navigation';
import type { DinersState, SupermarketInfo, SupermarketProduct } from '@/src/types/supermarket';
import { getProductPack, getStoreOfferIndex, packCostKopiykas } from '@/src/lib/retailMath';
import { scaleIngredientAmount } from '@/src/lib/recipePortions';

export interface RecipeSelection {
  recipe: RecipeSummary;
  servings: number;
}

export interface GroceryNeed {
  pantryId: string;
  label?: { uk: string; en: string };
  required: RecipeAmount | null;
  shortage: RecipeAmount | null;
  manualReview?: true;
  unknownStock?: true;
  reviewReason?: 'no-price' | 'incompatible-pack' | 'quantity';
}

export function groceryNeedLabel({ pantryId, label }: Pick<GroceryNeed, 'pantryId' | 'label'>, language: AppLanguage) {
  const ingredient = getIngredient(canonicalIngredientId(pantryId));
  return language === 'uk' ? (label?.uk || ingredient?.label || 'Невідомий продукт')
    : (label?.en || ingredient?.labelEn || 'Unknown ingredient');
}

export interface GroceryPurchase {
  need: GroceryNeed & { required: RecipeAmount; shortage: RecipeAmount };
  product: SupermarketProduct;
  pack: RecipeAmount;
  quantity: number;
}

export { normalizeRecipeAmount, normalizeStock, readGroceryPackage } from '@/src/lib/measurementUnits';

export function getPlannedServings({ adults, children }: DinersState): number {
  return Math.max(1, Math.round(adults + children * 0.6));
}

export function calculateGroceries(
  selections: readonly RecipeSelection[],
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null = null,
) {
  return createGroceryCalculator(pantry, store)(selections);
}

export function createGroceryCalculator(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null,
) {
  const storeProducts = new Map(store ? [...getStoreOfferIndex(store)].map(([id, product]) =>
    [id, { product, pack: getProductPack(product, true) }] as const
  ) : []);
  return (selections: readonly RecipeSelection[]) => calculateGroceriesWithProducts(selections, pantry, storeProducts);
}

function calculateGroceriesWithProducts(
  selections: readonly RecipeSelection[],
  pantry: Readonly<Record<string, PantryStock>>,
  storeProducts: ReadonlyMap<string, { product: SupermarketProduct; pack: RecipeAmount | null }>,
) {
  const quantities = new Map<string, Map<RecipeUnit, number>>();
  const toTaste = new Set<string>();
  const untracked = new Map<string, NonNullable<GroceryNeed['label']>>();
  const manual = new Map<string, GroceryNeed>();

  for (const { recipe, servings } of selections) {
    for (const [index, ingredient] of recipe.ingredients.entries()) {
      const canonicalId = ingredient.ingredientId ?? ingredient.pantryId;
      const definition = getIngredient(canonicalId);
      if (definition?.kind === 'household') continue;
      const id = canonicalId ?? `ingredient:${ingredient.name.toLowerCase().trim()}`;
      const translated = recipe.english.ingredients[index];
      const label = { uk: ingredient.name, en: translated?.name ?? ingredient.name };
      const scaled = scaleIngredientAmount(ingredient.amount, recipe.baseServings, servings);
      const basis = ingredient.measurementBasis;
      if (basis || definition?.kind === 'supply') {
        const required = scaled ? normalizeRecipeAmount(scaled) : null;
        const key = `${id}/${basis ?? 'supply'}/${required?.unit ?? ''}`;
        const previous = manual.get(key)?.required;
        if (required && previous) required.value += previous.value;
        const basisLabel = basis === 'cooked' ? { uk: 'після приготування', en: 'cooked quantity' }
          : basis === 'drained' ? { uk: 'зціджена вага', en: 'drained weight' } : null;
        manual.set(key, { pantryId: id, required, shortage: null, manualReview: true, reviewReason: 'quantity', label: basisLabel
          ? { uk: `${label.uk} (${basisLabel.uk})`, en: `${label.en} (${basisLabel.en})` } : label });
        continue;
      }
      if (!canonicalId && !untracked.has(id)) untracked.set(id, label);
      if (!scaled) {
        toTaste.add(id);
        continue;
      }
      const { value, unit } = normalizeRecipeAmount(scaled);
      const byUnit = quantities.get(id) ?? new Map<RecipeUnit, number>();
      byUnit.set(unit, (byUnit.get(unit) ?? 0) + value);
      quantities.set(id, byUnit);
    }
  }

  const needs: GroceryNeed[] = [];
  const purchases: GroceryPurchase[] = [];
  const review: GroceryNeed[] = [];
  let totalKopiykas = 0;

  for (const [pantryId, byUnit] of quantities) {
    const stock = pantry[pantryId];
    const available = stock?.quantity == null ? null : normalizeStock(stock.quantity, stock.unit);
    const { product, pack } = storeProducts.get(pantryId) ?? {};

    for (const [unit, demand] of byUnit) {
      const value = normalizeQuantity(demand);
      const inStock = available?.unit === unit ? available.value : 0;
      const remainder = quantityShortage(value, inStock);
      const need = {
        pantryId,
        ...(stock?.quantity === null && { unknownStock: true as const }),
        label: untracked.get(pantryId),
        required: { value, unit },
        shortage: { value: remainder, unit },
      };
      needs.push(need);
      if (remainder === 0) continue;
      const quantity = pack && requiredPackCount(need.shortage, pack);
      if (product && pack && quantity) {
        purchases.push({ need, product, pack, quantity });
        totalKopiykas += packCostKopiykas(product.priceUah, quantity);
      } else review.push({ ...need, reviewReason: product ? 'incompatible-pack' : 'no-price' });
    }

  }

  for (const pantryId of toTaste) {
    // A measured entry for this ingredient already provides the shopping baseline.
    if (quantities.has(pantryId)) continue;
    const stock = pantry[pantryId];
    const need = { pantryId, label: untracked.get(pantryId), required: null, shortage: null,
      ...(stock?.quantity === null && { unknownStock: true as const }) };
    needs.push(need);
    if (!stock?.quantity) review.push({ ...need, reviewReason: 'quantity' });
  }

  needs.push(...manual.values());
  review.push(...manual.values());
  return { needs, purchases, review, ...summarizePantryCoverage(needs, pantry), estimatedBuyUah: totalKopiykas / 100 };
}

function summarizePantryCoverage(needs: readonly GroceryNeed[], pantry: Readonly<Record<string, PantryStock>>) {
  const byIngredient = new Map<string, { share: number; lines: number; complete: boolean }>();
  const unknownIds = new Set<string>();

  for (const { pantryId, manualReview, required, shortage, unknownStock } of needs) {
    if (unknownStock) unknownIds.add(pantryId);
    const share = manualReview ? 0 : required && shortage
      ? 1 - shortage.value / required.value
      : Number((pantry[pantryId]?.quantity ?? 0) > 0);
    const totals = byIngredient.get(pantryId) ?? { share: 0, lines: 0, complete: true };
    totals.share += share;
    totals.lines++;
    totals.complete &&= !manualReview && (shortage ? shortage.value === 0 : share === 1);
    byIngredient.set(pantryId, totals);
  }

  let covered = 0;
  let coverage = 0;
  for (const { share, lines, complete } of byIngredient.values()) {
    if (complete) covered++;
    coverage += share / lines;
  }
  return { covered, coverage, total: byIngredient.size, unknownQuantities: unknownIds.size };

}
