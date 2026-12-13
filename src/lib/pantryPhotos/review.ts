// Turns a recognition result into review rows and, after the user confirms, into pantry changes.
// Rules that protect the pantry live here so they can be tested without a browser:
// - nothing is preselected that the user has to verify first;
// - a product that may appear on two photos is not counted twice by default;
// - in a fridge check, products already in stock are left unchanged unless the user picks an action;
// - lot ids are derived from the recognition, so confirming the same result twice cannot add it twice.
import { getIngredient } from '@/src/data/ingredients';
import { isPantryQuantity, isPantryUnit, type PantryUnit } from '@/src/data/pantryStock';
import { stableDigest } from '@/src/lib/firebase/operations';
import { foodKey } from '@/src/lib/food/normalize';
import { searchPantryItems } from '@/src/lib/pantryCatalog';
import { isPantryDate } from '@/src/lib/pantryDetails';
import { readPantryLot, type PantryLot } from '@/src/lib/pantryLots';
import { matchReceiptName, type ReceiptCandidate, type ReceiptMatch, type ReceiptMatchKind } from '@/src/lib/receipts/match';
import type { Certainty, PhotoCategory, PhotoMode, PhotoRecognition, RecognizedProduct } from './contract';

export type ReviewReason =
  | 'uncertain' | 'ambiguous' | 'probable' | 'not-in-catalog' | 'opened' | 'unknown-quantity' | 'expiry-read'
  | 'possible-duplicate' | 'already-stocked';
/** What happens to a row on confirmation. «keep» and «skip» change nothing. */
export type RowAction = 'new' | 'keep' | 'adjust' | 'skip';

export interface PhotoRow {
  key: string;
  name: string;
  seenName: string;
  ingredientId: string | null;
  candidates: ReceiptCandidate[];
  match: ReceiptMatchKind;
  category: PhotoCategory;
  certainty: Certainty;
  alternatives: string[];
  photos: number[];
  /** Empty quantity and unit mean «unknown amount», which the pantry supports. */
  quantity: string;
  unit: PantryUnit | '';
  /** Printed package amount kept as a hint when the stock itself stays unknown (e.g. an opened pack). */
  packageHint: string | null;
  expiresOn: string;
  openedOn: string;
  opened: boolean | null;
  action: RowAction;
  adjustLotId: string;
  adjustQuantity: string;
  duplicateOf: string | null;
  reasons: ReviewReason[];
}

export interface ExistingLots { (row: Pick<PhotoRow, 'ingredientId' | 'name'>): readonly PantryLot[] }

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const parseNumber = (text: string) => Number(text.trim().replace(',', '.'));

/** Catalog match for a recognised product: the base name first, then the visible name, then the English name. */
export function matchRecognized(item: Pick<RecognizedProduct, 'genericName' | 'name' | 'genericNameEn'>): ReceiptMatch {
  let fallback: ReceiptMatch | null = null;
  for (const text of [item.genericName, item.name]) {
    if (!text) continue;
    const match = matchReceiptName(text);
    if (match.kind === 'exact' || match.kind === 'probable') return match;
    if (match.kind === 'ambiguous' && !fallback) fallback = match;
    if (match.kind === 'non-food' && !fallback) fallback = match;
  }
  if (fallback) return fallback;
  // The English name is a hint only: the catalog lexicon is Ukrainian-first and reads «orange juice» as oranges,
  // so a match found through it is offered as a choice, never preselected.
  if (item.genericNameEn) {
    const match = matchReceiptName(item.genericNameEn);
    if (match.kind === 'exact' || match.kind === 'probable' || match.kind === 'ambiguous') {
      return { kind: 'ambiguous', ingredientId: null, candidates: match.candidates };
    }
  }
  // The lexicon may not know a base name the catalog does (e.g. «йогурт» for «Йогурт натуральний»).
  // The pantry search offers such products as choices; nothing is preselected from a search hit.
  for (const text of [item.genericName, item.genericNameEn]) {
    if (!text) continue;
    const found = searchPantryItems(text).slice(0, 6).flatMap(({ id }) => {
      const ingredient = getIngredient(id);
      return ingredient && !ingredient.kind ? [{ ingredientId: id, label: ingredient.label, labelEn: ingredient.labelEn }] : [];
    });
    if (found.length) return { kind: 'ambiguous', ingredientId: null, candidates: found };
  }
  return { kind: 'none', ingredientId: null, candidates: [] };
}

/** The stock the photo supports: counted items, or printed package amount × packages. Otherwise unknown. */
export function suggestedStock(item: RecognizedProduct): { quantity: number; unit: PantryUnit } | null {
  if (item.opened) return null;
  if (item.quantityBasis === 'label' && item.packageAmount) {
    const quantity = round3(item.packageAmount.value * (item.count ?? 1));
    return isPantryQuantity(quantity, item.packageAmount.unit) ? { quantity, unit: item.packageAmount.unit } : null;
  }
  if (item.quantityBasis === 'counted' && item.count) return { quantity: item.count, unit: 'pcs' };
  return null;
}

function identity(row: Pick<PhotoRow, 'ingredientId' | 'name'>) {
  return row.ingredientId ?? `name:${foodKey(row.name)}`;
}

/** Builds review rows. `existing` returns the active lots of a product so a fridge check can leave them alone. */
export function buildPhotoRows(recognition: PhotoRecognition, mode: PhotoMode, existing: ExistingLots): PhotoRow[] {
  const rows: PhotoRow[] = recognition.items.map((item, index) => {
    const match = matchRecognized(item);
    const stock = suggestedStock(item);
    const reasons: ReviewReason[] = [];
    if (item.certainty !== 'clear') reasons.push('uncertain');
    if (match.kind === 'ambiguous') reasons.push('ambiguous');
    if (match.kind === 'probable') reasons.push('probable');
    if (match.kind === 'none') reasons.push('not-in-catalog');
    if (item.opened) reasons.push('opened');
    if (!stock) reasons.push('unknown-quantity');
    if (item.expiryOnLabel) reasons.push('expiry-read');
    const hint = item.packageAmount ? `${item.packageAmount.value} ${item.packageAmount.unit}` : null;
    return {
      key: `item-${index}`, name: item.name, seenName: item.name,
      ingredientId: match.kind === 'non-food' ? null : match.ingredientId, candidates: match.candidates, match: match.kind,
      category: item.category, certainty: item.certainty, alternatives: item.alternatives, photos: item.photos,
      quantity: stock ? String(stock.quantity) : '', unit: stock?.unit ?? '', packageHint: stock ? null : hint,
      expiresOn: item.expiryOnLabel && isPantryDate(item.expiryOnLabel) ? item.expiryOnLabel : '', openedOn: '', opened: item.opened,
      // A product the model is unsure about, or one that is not food, is not preselected.
      action: match.kind === 'non-food' || item.certainty === 'unsure' ? 'skip' : 'new',
      adjustLotId: '', adjustQuantity: '', duplicateOf: null, reasons,
    };
  });

  // The same product on different photos may be one item photographed twice. The later row is kept for review,
  // marked, and not added unless the user decides it is a separate item. Rows on a shared photo are distinct items.
  const firstSeen = new Map<string, PhotoRow[]>();
  for (const row of rows) {
    const key = identity(row);
    const earlier = firstSeen.get(key) ?? [];
    // Only compare with rows that are not themselves possible duplicates.
    const twin = earlier.find((other) => other.photos.length > 0 && row.photos.length > 0 &&
      !other.photos.some((photo) => row.photos.includes(photo)));
    if (twin) {
      row.duplicateOf = twin.key;
      row.reasons.push('possible-duplicate');
      if (row.action === 'new') row.action = 'skip';
    } else firstSeen.set(key, [...earlier, row]);
  }

  if (mode === 'check') {
    for (const row of rows) {
      if (row.action === 'skip' || !existing(row).length) continue;
      // Already stocked: by default nothing changes. The user may add a lot, correct a lot or skip.
      row.reasons.push('already-stocked');
      row.action = 'keep';
    }
  }
  return rows;
}

/** Re-checks catalog-dependent markers after the user changes the product of a row. */
export function withProduct(row: PhotoRow, ingredientId: string | null, mode: PhotoMode, existing: ExistingLots): PhotoRow {
  const next = { ...row, ingredientId, reasons: row.reasons.filter((reason) => !['ambiguous', 'probable', 'not-in-catalog', 'already-stocked'].includes(reason)) };
  if (mode === 'check' && existing(next).length) {
    next.reasons.push('already-stocked');
    if (next.action === 'new') next.action = 'keep';
  } else if (next.action === 'keep' || next.action === 'adjust') next.action = 'new';
  return next;
}

export type RowProblem = 'product' | 'quantity' | 'unit' | 'expiry' | 'opened' | 'adjust';

/** Why a row cannot be saved as chosen, or null. Rows that change nothing are always valid. */
export function rowProblem(row: PhotoRow, lots: readonly PantryLot[], today: string): RowProblem | null {
  if (row.action === 'keep' || row.action === 'skip') return null;
  if (row.action === 'adjust') {
    const lot = lots.find(({ id }) => id === row.adjustLotId);
    const unit = lot?.stock.unit ?? row.unit;
    return lot && unit && isPantryQuantity(parseNumber(row.adjustQuantity), unit) ? null : 'adjust';
  }
  if (row.ingredientId) {
    const ingredient = getIngredient(row.ingredientId);
    if (!ingredient || ingredient.kind) return 'product';
  } else if (!row.name.trim() || row.name.trim().length > 160) return 'product';
  if (row.quantity.trim() || row.unit) {
    if (!row.unit || !isPantryUnit(row.unit)) return 'unit';
    if (!isPantryQuantity(parseNumber(row.quantity), row.unit)) return 'quantity';
  }
  if (row.expiresOn && !isPantryDate(row.expiresOn)) return 'expiry';
  if (row.openedOn && (!isPantryDate(row.openedOn) || row.openedOn > today)) return 'opened';
  return null;
}

/** Same session, same row, same attempt: same id. A deliberate re-import uses a new attempt. */
export async function photoLotId(sessionId: string, key: string, attempt: string) {
  return `purchase-${await stableDigest(JSON.stringify(['photo-lot', sessionId, key, attempt]))}`;
}

/** New independent lots for the rows marked «new». Purchases get today's date; a fridge check leaves it unknown. */
export async function buildPhotoLots(rows: readonly PhotoRow[], sessionId: string, attempt: string, mode: PhotoMode,
  today: string, now: Date): Promise<PantryLot[]> {
  const timestamp = now.toISOString();
  return Promise.all(rows.filter((row) => row.action === 'new').map(async (row) => {
    const id = await photoLotId(sessionId, row.key, attempt);
    const product = row.ingredientId ? { ingredientId: row.ingredientId, name: null }
      : { ingredientId: null, name: row.name.trim(), customProductId: id };
    const known = row.unit && row.quantity.trim();
    const lot = readPantryLot({
      id, ...product,
      stock: known ? { quantity: parseNumber(row.quantity), unit: row.unit } : { quantity: null, unit: null },
      acquiredOn: mode === 'purchase' ? today : null, expiresOn: row.expiresOn || null, openedOn: row.openedOn || null,
      createdAt: timestamp, updatedAt: timestamp, note: null,
    });
    if (!lot) throw new TypeError(`Invalid photo row ${row.key}`);
    return lot;
  }));
}

/** A corrected copy of an existing lot: only the amount changes; dates, including expiry, stay as they were. */
export function adjustedLot(lot: PantryLot, row: PhotoRow, now: Date): PantryLot | null {
  const unit = lot.stock.unit ?? (row.unit || null);
  if (!unit) return null;
  return readPantryLot({ ...lot, stock: { quantity: parseNumber(row.adjustQuantity), unit }, updatedAt: now.toISOString() });
}

export function photoRowIdentity(row: Pick<PhotoRow, 'ingredientId' | 'name'>) {
  return identity(row);
}
