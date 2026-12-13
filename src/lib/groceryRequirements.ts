import { canonicalIngredientId, getIngredient } from '@/src/data/ingredients';
import type { AppLanguage } from '@/src/context/SettingsContext';
import { normalizeQuantity, normalizeRecipeAmount, normalizeStock, quantityShortage, requiredPackCount } from '@/src/lib/measurementUnits';
import type { PantryStock } from '@/src/data/pantryStock';
import type { RecipeSummary, RecipeAmount, RecipeUnit } from '@/src/types/navigation';
import type { DinersState, SupermarketInfo, SupermarketProduct, WeekDayId } from '@/src/types/supermarket';
import { getProductPack, getStoreOfferIndex, packCostKopiykas } from '@/src/lib/retailMath';
import { menuDate } from '@/src/lib/menuWeeks';
import { isPantryExpired } from '@/src/lib/pantryDetails';
import { allocatePantryLots, type PantryLot, type PantryLotDemand } from '@/src/lib/pantryLots';
import { isPositiveQuantity } from '@/src/lib/domainValidation';
import { scaleIngredientAmount } from '@/src/lib/recipePortions';

export interface RecipeSelection {
  recipe: RecipeSummary;
  servings: number;
  day?: WeekDayId;
}

export interface DatedPantry {
  today: string;
  week: string;
  lots: readonly PantryLot[];
}

export function hasCalendarSensitiveStock(dated: DatedPantry | undefined) {
  if (!dated) return false;
  const lastDay = menuDate(dated.week, 'sun').toISOString().slice(0, 10);
  return dated.lots.some(({ expiresOn, acquiredOn, depleted }) => !depleted &&
    ((expiresOn && expiresOn >= dated.today && expiresOn < lastDay) || (acquiredOn && acquiredOn > dated.today)));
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
  dated?: DatedPantry,
) {
  return createGroceryCalculator(pantry, store, dated)(selections);
}

export function createGroceryCalculator(
  pantry: Readonly<Record<string, PantryStock>>,
  store: SupermarketInfo | null,
  dated?: DatedPantry,
) {
  const storeProducts = new Map(store ? [...getStoreOfferIndex(store)].map(([id, product]) =>
    [id, { product, pack: getProductPack(product, true) }] as const
  ) : []);
  const lotsByIngredient = new Map<string, PantryLot[]>();
  for (const lot of dated?.lots ?? []) {
    if (!lot.ingredientId || lot.depleted) continue;
    const list = lotsByIngredient.get(lot.ingredientId) ?? [];
    list.push(lot);
    lotsByIngredient.set(lot.ingredientId, list);
  }
  return (selections: readonly RecipeSelection[]) => calculateGroceriesWithProducts(selections, pantry, storeProducts, lotsByIngredient, dated);
}

function calculateGroceriesWithProducts(
  selections: readonly RecipeSelection[],
  pantry: Readonly<Record<string, PantryStock>>,
  storeProducts: ReadonlyMap<string, { product: SupermarketProduct; pack: RecipeAmount | null }>,
  lotsByIngredient: ReadonlyMap<string, PantryLot[]>,
  dated?: DatedPantry,
) {
  const quantities = new Map<string, Map<RecipeUnit, number>>();
  const toTaste = new Map<string, string>();
  const untracked = new Map<string, NonNullable<GroceryNeed['label']>>();
  const manual = new Map<string, GroceryNeed>();

  const measuredByDate: PantryLotDemand[] = [];
  const calendar = new Map<WeekDayId, string>();
  for (const { recipe, servings, day } of selections) {
    let on = dated?.today ?? '';
    if (dated && day) {
      let date = calendar.get(day);
      if (!date) {
        date = menuDate(dated.week, day).toISOString().slice(0, 10);
        calendar.set(day, date);
      }
      if (date > on) on = date;
    }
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
        if ((toTaste.get(id) ?? '') <= on) toTaste.set(id, on);
        continue;
      }
      const { value, unit } = normalizeRecipeAmount(scaled);
      const byUnit = quantities.get(id) ?? new Map<RecipeUnit, number>();
      byUnit.set(unit, (byUnit.get(unit) ?? 0) + value);
      quantities.set(id, byUnit);
      if (lotsByIngredient.has(id) && (unit === 'g' || unit === 'ml' || unit === 'piece') && isPositiveQuantity(value)) {
        measuredByDate.push({ ingredientId: id, value, unit, on });
      }
    }
  }

  const allocated = new Map<string, number>();
  if (dated && measuredByDate.length) {
    const ids = new Set(measuredByDate.map(({ ingredientId }) => ingredientId));
    const relevant = [...ids].flatMap((id) => lotsByIngredient.get(id) ?? []);
    for (const { demand, shortage } of allocatePantryLots(relevant, measuredByDate)) {
      const key = `${demand.ingredientId}/${demand.unit}`;
      allocated.set(key, (allocated.get(key) ?? 0) + quantityShortage(demand.value, shortage));
    }
  }
  const needs: GroceryNeed[] = [];
  const purchases: GroceryPurchase[] = [];
  const review: GroceryNeed[] = [];
  let totalKopiykas = 0;

  const quantityUnknown = (id: string) => lotsByIngredient.has(id)
    ? lotsByIngredient.get(id)!.some((lot) => lot.stock.quantity === null && !isPantryExpired(lot.expiresOn, dated!.today))
    : pantry[id]?.quantity === null;
  for (const [pantryId, byUnit] of quantities) {
    const stock = pantry[pantryId];
    const available = stock?.quantity == null ? null : normalizeStock(stock.quantity, stock.unit);
    const { product, pack } = storeProducts.get(pantryId) ?? {};

    for (const [unit, demand] of byUnit) {
      const value = normalizeQuantity(demand);
      const inStock = lotsByIngredient.has(pantryId) ? allocated.get(`${pantryId}/${unit}`) ?? 0 : available?.unit === unit ? available.value : 0;
      const remainder = quantityShortage(value, inStock);
      const need = {
        pantryId,
        ...(quantityUnknown(pantryId) && { unknownStock: true as const }),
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

  for (const [pantryId, on] of toTaste) {
    // A measured entry for this ingredient already provides the shopping baseline.
    if (quantities.has(pantryId)) continue;
    const stock = pantry[pantryId];
    const hasStock = lotsByIngredient.has(pantryId) ? lotsByIngredient.get(pantryId)!.some((lot) => lot.stock.quantity !== null &&
      !isPantryExpired(lot.expiresOn, on) && (!lot.acquiredOn || lot.acquiredOn <= on)) : Boolean(stock?.quantity);
    const need = { pantryId, label: untracked.get(pantryId), required: null, shortage: null,
      ...(!hasStock && { reviewReason: 'quantity' as const }),
      ...(quantityUnknown(pantryId) && { unknownStock: true as const }) };
    needs.push(need);
    if (!hasStock) review.push(need);
  }

  needs.push(...manual.values());
  review.push(...manual.values());
  return { needs, purchases, review, ...summarizePantryCoverage(needs), estimatedBuyUah: totalKopiykas / 100 };
}

function summarizePantryCoverage(needs: readonly GroceryNeed[]) {
  const byIngredient = new Map<string, { share: number; lines: number; complete: boolean }>();
  const unknownIds = new Set<string>();

  for (const { pantryId, manualReview, required, shortage, unknownStock, reviewReason } of needs) {
    if (unknownStock) unknownIds.add(pantryId);
    const share = manualReview ? 0 : required && shortage
      ? 1 - shortage.value / required.value
      : Number(reviewReason !== 'quantity');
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
