// Turns reviewed receipt lines into pantry lots with deterministic ids.
// The same receipt always produces the same lot ids, so a repeated import, a retry after a network error
// or the same receipt imported on a second device cannot create a second copy of a purchase. The ids use
// the existing "purchase-<sha256>" form that the sync layer already treats as a confirmed purchase.
import { getIngredient } from '@/src/data/ingredients';
import { isPantryQuantity, isPantryUnit, type PantryUnit } from '@/src/data/pantryStock';
import { stableDigest } from '@/src/lib/firebase/operations';
import { isPantryDate } from '@/src/lib/pantryDetails';
import { readPantryLot, type PantryLot } from '@/src/lib/pantryLots';
import { foodKey } from '@/src/lib/food/normalize';
import type { ParsedReceipt } from './parse';

export interface ReceiptImportDraft {
  ingredientId: string | null;
  /** Shown name for a product outside the catalog. */
  name: string;
  quantity: number | null;
  unit: PantryUnit | null;
  expiresOn: string | null;
}

/**
 * Identifies the purchase, not the photo: store, date and printed total. Two photos of one receipt
 * read slightly differently by OCR still agree on these. Without a date or total the recognised lines
 * are used as well. Only the digest is kept; the receipt text itself is not stored.
 */
export async function receiptFingerprint(receipt: Pick<ParsedReceipt, 'store' | 'purchasedOn' | 'total' | 'lines'>) {
  const header = ['receipt-v1', receipt.store?.id ?? null, receipt.purchasedOn, receipt.total];
  return stableDigest(JSON.stringify(receipt.purchasedOn && receipt.total !== null ? header
    // Preserve the fallback fingerprint used before an unspecified package count stayed null.
    : [...header, receipt.lines.map(({ name, quantity, total, weighed }) => [foodKey(name), quantity ?? (weighed ? null : 1), total])]));
}

/** Product identity inside a receipt: the catalog id (or the folded name) and its occurrence number. */
export function receiptLineKeys(drafts: ReadonlyArray<Pick<ReceiptImportDraft, 'ingredientId' | 'name'>>) {
  const seen = new Map<string, number>();
  return drafts.map(({ ingredientId, name }) => {
    const product = ingredientId ?? `name:${foodKey(name)}`;
    const count = (seen.get(product) ?? 0) + 1;
    seen.set(product, count);
    return `${product}#${count}`;
  });
}

/** Attempt 0 is the first import; a deliberate second import of the same receipt uses a new attempt token. */
export async function receiptLotId(fingerprint: string, key: string, attempt: string) {
  return `purchase-${await stableDigest(JSON.stringify(['receipt-lot', fingerprint, key, attempt]))}`;
}

/** The purchase date stays unknown when the receipt has none or it is in the future (an OCR error). */
export function receiptAcquiredOn(purchasedOn: string | null, today: string) {
  return purchasedOn && isPantryDate(purchasedOn) && purchasedOn <= today ? purchasedOn : null;
}

export function isValidReceiptDraft(draft: ReceiptImportDraft) {
  const ingredient = draft.ingredientId ? getIngredient(draft.ingredientId) : undefined;
  const product = draft.ingredientId ? Boolean(ingredient && !ingredient.kind) : draft.name.trim().length > 0 && draft.name.trim().length <= 160;
  const amount = (draft.quantity === null && draft.unit === null) || (isPantryUnit(draft.unit) && isPantryQuantity(draft.quantity, draft.unit));
  return product && amount &&
    (draft.expiresOn === null || isPantryDate(draft.expiresOn));
}

export async function buildReceiptLots(
  drafts: readonly ReceiptImportDraft[], fingerprint: string, attempt: string, acquiredOn: string | null, now: Date,
): Promise<PantryLot[]> {
  const timestamp = now.toISOString();
  const keys = receiptLineKeys(drafts);
  return Promise.all(drafts.map(async (draft, index) => {
    if (!isValidReceiptDraft(draft)) throw new TypeError(`Invalid receipt line ${keys[index]}`);
    const id = await receiptLotId(fingerprint, keys[index], attempt);
    const product = draft.ingredientId ? { ingredientId: draft.ingredientId, name: null }
      : { ingredientId: null, name: draft.name.trim(), customProductId: id };
    const lot = readPantryLot({
      id, ...product, stock: { quantity: draft.quantity, unit: draft.unit }, acquiredOn, expiresOn: draft.expiresOn,
      openedOn: null, createdAt: timestamp, updatedAt: timestamp, note: null,
    });
    if (!lot) throw new TypeError(`Invalid receipt line ${keys[index]}`);
    return lot;
  }));
}
