// Shared contract for recognising groceries on photos. The browser prepares the photos and the server checks
// them again: both use the same limits, the same image sniffing and the same validation of the model's answer.
// Everything the model returns is treated as untrusted data and reduced to this small, fixed shape.

/** Photos per request. Each photo costs model input tokens, so a fridge is covered by up to three shots. */
export const MAX_PHOTOS = 3;
/** Longest side after the browser resizes a photo. Enough to read «1 л» or «900 г» on a package. */
export const MAX_PHOTO_SIDE = 1600;
export const MIN_PHOTO_SIDE = 240;
/** Original file chosen by the user, before resizing. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
/** One prepared photo (JPEG after resizing) and all photos of one request. */
export const MAX_PHOTO_BYTES = 700 * 1024;
export const MAX_TOTAL_PHOTO_BYTES = 1_600 * 1024;
/** JSON body: base64 inflates by 4/3, plus a little for the other fields. */
export const MAX_PHOTO_REQUEST_BYTES = Math.ceil(MAX_TOTAL_PHOTO_BYTES * 4 / 3) + 8 * 1024;
export const MAX_RECOGNIZED_ITEMS = 40;
export const MAX_NAME_LENGTH = 80;

export type PhotoType = 'image/jpeg' | 'image/png' | 'image/webp';
export const PHOTO_TYPES: readonly PhotoType[] = ['image/jpeg', 'image/png', 'image/webp'];
export type PhotoMode = 'purchase' | 'check';

export const PHOTO_CATEGORIES = [
  'vegetables', 'fruits', 'eggs', 'dairy', 'meat', 'fish', 'sausages', 'drinks', 'sauces', 'grains', 'canned', 'frozen',
  'bakery', 'sweets', 'other',
] as const;
export type PhotoCategory = typeof PHOTO_CATEGORIES[number];
/** How sure the model is that it saw this product. Words, not invented percentages. */
export const CERTAINTIES = ['clear', 'likely', 'unsure'] as const;
export type Certainty = typeof CERTAINTIES[number];
/** Where a quantity comes from: counted items, a printed package amount, or nothing reliable. */
export const QUANTITY_BASES = ['counted', 'label', 'unknown'] as const;
export type QuantityBasis = typeof QUANTITY_BASES[number];
export const PHOTO_ISSUES = ['blurry', 'dark', 'no_food', 'partial'] as const;
export type PhotoIssue = typeof PHOTO_ISSUES[number];
export type PackageUnit = 'g' | 'kg' | 'ml' | 'l';

export interface RecognizedProduct {
  /** What the package or product shows, in the interface language. */
  name: string;
  /** The base product without brand or fat content («молоко»), Ukrainian and English. */
  genericName: string;
  genericNameEn: string;
  category: PhotoCategory;
  /** Whole items that are clearly countable (three tomatoes, two packs). */
  count: number | null;
  /** Nominal amount printed on one package, only when legible. */
  packageAmount: { value: number; unit: PackageUnit } | null;
  /** True when the package is visibly opened or partly used, null when it cannot be told. */
  opened: boolean | null;
  quantityBasis: QuantityBasis;
  /** A date printed on the package and readable on the photo. Never estimated from appearance. */
  expiryOnLabel: string | null;
  certainty: Certainty;
  alternatives: string[];
  /** Indexes of the photos that show this product (0-based). */
  photos: number[];
}

export interface PhotoRecognition {
  items: RecognizedProduct[];
  issues: { photo: number; issue: PhotoIssue }[];
}

export interface PhotoRequest {
  requestId: string;
  language: 'uk' | 'en';
  mode: PhotoMode;
  images: { type: PhotoType; data: string }[];
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Plain text only: no markup, control characters or line breaks; trimmed to a short label. */
export function cleanLabel(value: unknown, max = MAX_NAME_LENGTH): string {
  if (typeof value !== 'string') return '';
  return value.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f<>{}[\]`\\]/gu, ' ')
    .replace(/\s+/gu, ' ').trim().slice(0, max).trim();
}

const isDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && value >= '2000-01-01' && value <= '2100-12-31';
};

function readAmount(value: unknown): RecognizedProduct['packageAmount'] {
  const amount = record(value);
  const unit = amount.unit;
  const number = amount.value;
  if (unit !== 'g' && unit !== 'kg' && unit !== 'ml' && unit !== 'l') return null;
  if (typeof number !== 'number' || !Number.isFinite(number) || number <= 0) return null;
  const limit = unit === 'g' || unit === 'ml' ? 20_000 : 20;
  return number <= limit ? { value: Math.round(number * 1000) / 1000, unit } : null;
}

/**
 * Validates the model's JSON. Unknown fields are dropped, items without a name are dropped, and anything the
 * model cannot back up (a quantity without a basis, a count of an opened package) is reduced to «unknown».
 * Throws only when the answer is not the expected object at all.
 */
export function readPhotoRecognition(value: unknown, photoCount: number): PhotoRecognition {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray((value as { items?: unknown }).items)) {
    throw new Error('invalid');
  }
  const data = value as { items: unknown[]; issues?: unknown };
  const photoIndex = (index: unknown): index is number => Number.isInteger(index) && (index as number) >= 0 && (index as number) < photoCount;
  const items = data.items.slice(0, MAX_RECOGNIZED_ITEMS).flatMap((raw): RecognizedProduct[] => {
    const item = record(raw);
    const name = cleanLabel(item.name);
    const genericName = cleanLabel(item.genericName) || name;
    if (!name) return [];
    const category = PHOTO_CATEGORIES.includes(item.category as PhotoCategory) ? item.category as PhotoCategory : 'other';
    const certainty = CERTAINTIES.includes(item.certainty as Certainty) ? item.certainty as Certainty : 'unsure';
    const opened = item.opened === true ? true : item.opened === false ? false : null;
    let basis = QUANTITY_BASES.includes(item.quantityBasis as QuantityBasis) ? item.quantityBasis as QuantityBasis : 'unknown';
    const count = Number.isInteger(item.count) && (item.count as number) >= 1 && (item.count as number) <= 99 ? item.count as number : null;
    const packageAmount = readAmount(item.packageAmount);
    // An opened package is not assumed to be full: its printed amount is kept only as a hint, never as stock.
    if (opened) basis = 'unknown';
    if (basis === 'label' && !packageAmount) basis = count ? 'counted' : 'unknown';
    if (basis === 'counted' && !count) basis = 'unknown';
    const photos = [...new Set(Array.isArray(item.photos) ? item.photos.filter(photoIndex) : [])].sort((a, b) => a - b);
    return [{
      name, genericName, genericNameEn: cleanLabel(item.genericNameEn), category, count: opened ? null : count, packageAmount,
      opened, quantityBasis: basis, expiryOnLabel: isDate(item.expiryOnLabel) ? item.expiryOnLabel : null, certainty,
      alternatives: [...new Set((Array.isArray(item.alternatives) ? item.alternatives : []).map((text) => cleanLabel(text)).filter(Boolean))]
        .filter((text) => text !== name).slice(0, 3),
      photos: photos.length ? photos : photoCount === 1 ? [0] : [],
    }];
  });
  const issues = (Array.isArray(data.issues) ? data.issues : []).flatMap((raw) => {
    const issue = record(raw);
    return photoIndex(issue.photo) && PHOTO_ISSUES.includes(issue.issue as PhotoIssue)
      ? [{ photo: issue.photo as number, issue: issue.issue as PhotoIssue }] : [];
  }).slice(0, photoCount * PHOTO_ISSUES.length);
  return { items, issues };
}

/** Recognises the file type from its first bytes, ignoring the name and the declared type. */
export function sniffPhotoType(bytes: Uint8Array): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)) return 'image/png';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** Reads the pixel size from the image header (JPEG SOF, PNG IHDR, WebP VP8/VP8L/VP8X). Null for a broken header. */
export function photoDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const type = sniffPhotoType(bytes);
  const u16 = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  const le16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const le24 = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  if (type === 'image/png') {
    if (bytes.length < 24 || String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return null;
    const width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    const height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
    return width && height ? { width, height } : null;
  }
  if (type === 'image/jpeg') {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) { at += marker === 0xff ? 1 : 2; continue; }
      const length = u16(at + 2);
      if (length < 2) return null;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = u16(at + 5);
        const width = u16(at + 7);
        return width && height ? { width, height } : null;
      }
      at += 2 + length;
    }
    return null;
  }
  if (type === 'image/webp') {
    if (bytes.length < 30) return null;
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === 'VP8X') return { width: le24(24) + 1, height: le24(27) + 1 };
    if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
    }
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export function decodeBase64(text: string): Uint8Array | null {
  if (typeof text !== 'string' || !text.length || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64'));
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export type PhotoRequestError = 'input' | 'format' | 'size' | 'dimensions';

/** Server-side check of a request: shape, count, real format (matches the declared one), size and pixel size. */
export function readPhotoRequest(value: unknown): { request: PhotoRequest; bytes: Uint8Array[] } | { error: PhotoRequestError } {
  const body = record(value);
  const { requestId, language, mode, images } = body;
  if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId) || (language !== 'uk' && language !== 'en') ||
      (mode !== 'purchase' && mode !== 'check') || !Array.isArray(images) || !images.length || images.length > MAX_PHOTOS ||
      Object.keys(body).some((key) => !['requestId', 'language', 'mode', 'images'].includes(key))) return { error: 'input' };
  const bytes: Uint8Array[] = [];
  let total = 0;
  for (const raw of images) {
    const image = record(raw);
    if (!PHOTO_TYPES.includes(image.type as PhotoType) || typeof image.data !== 'string' || Object.keys(image).length !== 2) return { error: 'input' };
    if (image.data.length > Math.ceil(MAX_PHOTO_BYTES * 4 / 3) + 4) return { error: 'size' };
    const decoded = decodeBase64(image.data);
    if (!decoded) return { error: 'input' };
    if (sniffPhotoType(decoded) !== image.type) return { error: 'format' };
    if (decoded.length > MAX_PHOTO_BYTES) return { error: 'size' };
    total += decoded.length;
    const size = photoDimensions(decoded);
    if (!size) return { error: 'format' };
    if (Math.max(size.width, size.height) > MAX_PHOTO_SIDE || Math.min(size.width, size.height) < MIN_PHOTO_SIDE / 2) return { error: 'dimensions' };
    bytes.push(decoded);
  }
  if (total > MAX_TOTAL_PHOTO_BYTES) return { error: 'size' };
  return { request: { requestId, language, mode, images: images as PhotoRequest['images'] }, bytes };
}
