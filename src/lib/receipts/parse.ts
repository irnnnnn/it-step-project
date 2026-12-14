// Parses the text of a Ukrainian supermarket receipt (typed or recognised by OCR) into purchase lines.
// It only reports what the text states: a missing quantity, price or date stays null.
// Service lines (tax, payment, card, fiscal ids, change, totals) are never turned into products,
// and they are not kept in the result either.

import type { OcrLine } from './ocrLayout';

// JavaScript's \b only knows ASCII letters; receipts are Cyrillic. ur() rewrites \b as a Unicode word boundary.
const BOUNDARY = String.raw`(?:(?<![\p{L}\d])(?=[\p{L}\d])|(?<=[\p{L}\d])(?![\p{L}\d]))`;
function ur(source: RegExp) {
  return new RegExp(source.source.replaceAll('\\b', BOUNDARY), source.flags.includes('u') ? source.flags : source.flags + 'u');
}

export type ReceiptAmountUnit = 'g' | 'kg' | 'ml' | 'l' | 'pcs';
export interface ReceiptAmount { value: number; unit: ReceiptAmountUnit }

export type ReceiptField = 'name' | 'quantity' | 'unitPrice' | 'total' | 'package';

export interface ReceiptLine {
  /** Stable within one receipt text: the index of the line that closed the item. */
  key: string;
  name: string;
  /** Printed package count or measured amount. */
  quantity: number | null;
  quantityUnit: ReceiptAmountUnit | null;
  /** Size of one package taken from the name, e.g. "900г" or "10шт". */
  packageAmount: ReceiptAmount | null;
  weighed: boolean;
  unitPrice: number | null;
  /** Line sum as printed, before a discount printed on its own line. */
  total: number | null;
  /** Discount attributed to this line (positive number). */
  discount: number | null;
  confidence?: number;
  /** Values the parser had to guess or could not cross-check. */
  uncertain: ReceiptField[];
}

export interface ParsedReceipt {
  store: { id: string; name: string } | null;
  /** ISO date, only when printed on the receipt. */
  purchasedOn: string | null;
  lines: ReceiptLine[];
  /** Total amount to pay as printed. */
  total: number | null;
  /** Discounts that could not be attached to a line. */
  receiptDiscount: number | null;
  /** Sum of line totals minus discounts, for comparing with the printed total. */
  linesTotal: number;
  warnings: Array<'total-mismatch' | 'no-lines' | 'no-total' | 'adjusted-items'>;
}

/** Retail chains recognised by name. A match only names the store; layouts are parsed generically. */
const STORES: ReadonlyArray<{ id: string; name: string; pattern: RegExp }> = [
  { id: 'atb', name: 'АТБ', pattern: ur(/\bАТБ\b|\bATB\b|АТБ-?МАРКЕТ/iu) },
  { id: 'silpo', name: 'Сільпо', pattern: ur(/С[ІI]ЛЬПО|\bSILPO\b/iu) },
  { id: 'novus', name: 'NOVUS', pattern: ur(/\bNOVUS\b|\bНОВУС\b/iu) },
  { id: 'varus', name: 'VARUS', pattern: ur(/\bVARUS\b|\bВАРУС\b/iu) },
  { id: 'tavria', name: 'Таврія В', pattern: /ТАВР[ІI]Я/iu },
  { id: 'fora', name: 'Фора', pattern: ur(/\bФОРА\b|\bFORA\b/iu) },
  { id: 'auchan', name: 'Auchan', pattern: ur(/\bAUCHAN\b|\bАШАН\b/iu) },
  { id: 'metro', name: 'METRO', pattern: ur(/\bMETRO\b|\bМЕТРО\b/iu) },
  { id: 'fozzy', name: 'Fozzy', pattern: ur(/\bFOZZY\b|\bФОЗЗІ\b/iu) },
  { id: 'velmart', name: 'Велмарт', pattern: ur(/ВЕЛМАРТ|\bVELMART\b/iu) },
  { id: 'eko', name: 'ЕКО маркет', pattern: /ЕКО[\s-]?МАРКЕТ/iu },
  { id: 'nash-kray', name: 'Наш Край', pattern: /НАШ\s+КРАЙ/iu },
];

// Lines that end the item list or never describe a product.
const SERVICE = [
  ur(/^(разом|всього|сума|до\s+сплати|підсумок|итого|total|subtotal)\b/iu),
  ur(/\b(пдв|податок|акциз|vat|tax)\b/iu),
  ur(/\b(картка|карта|card|visa|mastercard|master\s*card|maestro|приватбанк|монобанк|термінал|терминал|ррн|rrn|код\s+авт|auth|еквайр|платіжн|pos)\b/iu),
  /\*{3,}\d{2,}|\d{4}[\s*xх]{2,}\d{4}/iu,
  ur(/\b(готівка|готівкою|решта|здача|оплата|оплачено|безготівк|cash|change)\b/iu),
  ur(/\b(чек|фіскальн|фн|пн|ід|ідентиф|прро|рро|зн|касир|каса|кассир|смена|зміна|док|документ|онлайн|offline|офлайн)\b/iu),
  ur(/\b(тов|тзов|фоп|пп|прат|llc|ltd)\b|\b(вул|вулиця|просп|пр-т|місто|буд|тел|tel)\b|(?:^|\s)(?:м|смт|с)\.\s*\p{Lu}/iu),
  ur(/^(?:супермаркет\b|магазин\s*№|списано\s+бонус|нараховано\s+бонус)/iu),
  ur(/\b(invoice|receipt|дякуємо|спасибі|thank|бонус\p{L}*|бали|балів|картка\s+лояльн|www\.|https?:|\.ua\b|qr)\b/iu),
  /^[-=_*.~\s]+$/u,
];
const TOTAL = ur(/^(сума|разом|всього|до\s+сплати|підсумок|итого|total)\b[^\d-]*(-?(?:\d{1,3}(?:\s+\d{3})+|\d+)[.,]\d{2})/iu);
const ADJUSTMENT = /^(?:сторно|скасован\p{L}*|скасування|повернення|корекція|void|cancelled|canceled|refund)(?![\p{L}\d])\s*[:—-]?\s*/iu;
const DISCOUNT = ur(/^(знижка|знижки|дисконт|акція|акц\.?|скидка|discount)\b/iu);
const RECEIPT_DISCOUNT = ur(/\b(?:на\s+(?:весь\s+)?чек|загальна)\b/iu);
// Tax group letter printed after a line sum: "38,90 А".
const MONEY_AT_END = /(-?\d{1,6}[.,]\d{2})\s*(?:грн\.?|uah|₴)?\s*(?:[АБВГДЕМAB]|\*)?\s*$/iu;
const MEASUREMENT = String.raw`(-?\d{1,4}(?:[.,]\d{1,3})?)\s*(кг|kg|шт\.?|pcs|гр|г|g|мл|ml|л|l)?\s*[xх×*]\s*(\d{1,6}[.,]\d{2})`;
const QUANTITY_LINE = new RegExp(String.raw`^${MEASUREMENT}(?:\s*=?\s*(-?\d{1,6}[.,]\d{2}))?\s*(?:[АБВГДЕМAB]|\*)?\s*$`, 'iu');
const INLINE_QUANTITY = new RegExp(String.raw`(?<![\p{L}\d.,])${MEASUREMENT}\s*=?\s*$`, 'iu');
const BARCODE = /^(?:#|арт\.?|артикул|код)?\s*:?\s*\d{6,14}\s*$/iu;

const money = (text: string) => Math.round(Number(text.replace(/\s+/gu, '').replace(',', '.')) * 100) / 100;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', I: 'І', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', W: 'Ш', X: 'Х', Y: 'У',
  a: 'а', b: 'ь', c: 'с', e: 'е', i: 'і', k: 'к', m: 'м', n: 'п', o: 'о', p: 'р', r: 'г', u: 'и', w: 'ш', x: 'х', y: 'у',
};
const LOOKALIKE_WORD = /^(?:JI|[ABCEHIKMOPTWXYabceikmnopruwxy\d-])+$/u;

/**
 * OCR with Ukrainian and English models reads Cyrillic print as Latin look-alikes ("MOJIOKO",
 * "ynbTpanacTepu3oBaHe") and letters inside numbers ("4O,5O"). On a Cyrillic receipt a word is rewritten
 * only when every letter has a Cyrillic look-alike or it already mixes scripts; genuine Latin words such as
 * "Coca-Cola" (with "l") stay as they are. An English receipt is left untouched.
 */
function fixLookalikes(line: string, cyrillicReceipt: boolean) {
  const fixed = line.replace(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu, (word) => {
    if (!/\p{L}/u.test(word)) return word;
    const hasCyrillic = /\p{Script=Cyrillic}/u.test(word);
    if (!hasCyrillic && !(cyrillicReceipt && LOOKALIKE_WORD.test(word) && /\p{L}{2}/u.test(word))) return word;
    if (/^\d/u.test(word)) return word;
    // "ynbTpanacTepu3oBaHe": a lowercase word read with stray capitals is kept lowercase.
    const lower = !hasCyrillic && (word.match(/[a-z]/gu) ?? []).length > (word.match(/[A-Z]/gu) ?? []).length;
    const cyrillicWord = word.replaceAll('JI', 'Л')
      .replace(/[A-Za-z]/gu, (letter) => LATIN_TO_CYRILLIC[letter] ?? letter)
      .replace(/(?<=\p{L})0(?=\p{L}|$)/gu, 'О').replace(/(?<=\p{L})3(?=\p{L})/gu, 'з');
    return lower ? cyrillicWord[0] + cyrillicWord.slice(1).toLowerCase() : cyrillicWord;
  });
  if (!cyrillicReceipt) return fixed;
  // Units printed right after a number: "900r", "1n", "100wT", "0,756 kr".
  return fixed
    .replace(/(?<=\d\s?)(?:kr|кr|kг|KI|KT|КI|KГ)(?![\p{L}])/gu, 'кг')
    .replace(/(?<=\d\s?)(?:mn|мn|mл)(?![\p{L}])/gu, 'мл')
    .replace(/(?<=\d\s?)(?:wT|wt|шT|wт)(?![\p{L}])/gu, 'шт')
    .replace(/(?<=\d)(?:r|rp)(?![\p{L}])/gu, 'г')
    .replace(/(?<=\d)(?:n|JI)(?![\p{L}])/gu, 'л');
}

/** True when most letters of the receipt are Cyrillic. */
export function isCyrillicReceipt(text: string) {
  const cyrillic = (text.match(/\p{Script=Cyrillic}/gu) ?? []).length;
  const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
  return cyrillic > latin;
}

/** Typical OCR confusions: look-alike letters in words, letters inside numbers. */
export function normalizeReceiptLine(line: string, cyrillicReceipt = isCyrillicReceipt(line)) {
  // Stray marks OCR finds at the paper edge ("| 1,120 x 42,00").
  return fixLookalikes(line.replaceAll('−', '-').replace(/[ \t]+/gu, ' ').replace(/^[|¦!:;'"`_~•·]+\s*/u, ''), cyrillicReceipt)
    .replace(/(?<=\d[.,]?)[OoОо]+(?![a-zа-яіїєґ])/gu, (run) => '0'.repeat(run.length))
    .replace(/(?<![\p{L}\d])[OoОо](?=[.,]\d)/gu, '0')
    .replace(ur(/(?<=\d)\s*[,.]\s+(?=\d{2}\b)/gu), ',')
    .replace(/(?<=\d)[lIі|](?=\d)/gu, '1')
    .replace(/\s+/gu, ' ')
    .trim();
}

function normalizeReceiptNumbers(line: string) {
  return line
    // These letter shapes are accepted only in the printed quantity slot, before a unit and multiplier.
    .replace(/(?<![\p{L}\d])([ІI|lЗ])(?=\s*(?:шт|wt|wr|wrt|ut|ur|шt|шr|шг|шгт)\.?\s*[xх×*])/giu,
      (glyph) => /^[зЗ]$/u.test(glyph) ? '3' : '1')
    .replace(/(?<![\p{L}\d])([lLІI])(?:ut|ur|wt|wr|wrt)(?=\s*[xх×*])/giu, '1 шт')
    .replace(/(?<=\d)\s*(?:wt|wr|wrt|ut|ur|uт|шr|шг|шгт)\.?(?=\s*[xх×*])/giu, ' шт')
    .replace(/(?<=\d[.,]\d{2})\s+4$/u, ' А') // A separated tax-group glyph, never a digit in the amount.
    .replace(/(?<=\d)\s+r(?![\p{L}\d])/gu, ' г');
}

/** Package size from a product name: "900Г", "0,5л", "1.5 L", "10шт", "2x200г". */
const unitOf = (text: string): ReceiptAmountUnit => {
  const unit = text.toLowerCase();
  if (unit === 'г' || unit === 'гр' || unit === 'g') return 'g';
  if (unit === 'кг' || unit === 'kg') return 'kg';
  if (unit === 'мл' || unit === 'ml') return 'ml';
  if (unit === 'л' || unit === 'l') return 'l';
  return 'pcs';
};

export function packageAmountFromName(name: string): ReceiptAmount | null {
  const multi = ur(/(\d{1,3})\s*[xх×*]\s*(\d+(?:[.,]\d+)?)\s*(г|гр|g|кг|kg|мл|ml|л|l)\b/iu).exec(name);
  const single = /(?:^|[^\d%.,])(\d+(?:[.,]\d+)?)\s*(г|гр|g|кг|kg|мл|ml|л|l|шт|pcs)\.?(?![\p{L}\d])/iu.exec(name);
  if (multi) {
    const value = Number(multi[2].replace(',', '.')) * Number(multi[1]);
    return value > 0 ? { value: round3(value), unit: unitOf(multi[3]) } : null;
  }
  if (!single) return null;
  const value = Number(single[1].replace(',', '.'));
  return value > 0 ? { value: round3(value), unit: unitOf(single[2]) } : null;
}

const WEIGHED = ur(/\b(ваг|вагов\p{L}*|на\s+вагу|кг)\b/iu);
const SALE_END = /\s+(?:ваг(?:ов\p{L}*)?|ваі|ват|вар|вag|bat|bai|gar|par)$/iu;
const WRAPPED_UNIT = /^(?:г|r|л|n|мл|ml|кг|kg|шт)$/iu;

function adjustmentKey(name: string) {
  return name.toLowerCase().replace(SALE_END, '').replace(/[^\p{L}\d]+/gu, ' ').trim();
}

function needsPackageReview(name: string) {
  return /\d{2,4}(?:[^\p{L}\d%]|[IІlr°]|wt|ut|wr)*$/iu.test(name);
}

function detectStore(lines: readonly string[]) {
  for (const line of lines.slice(0, 12)) {
    const store = STORES.find(({ pattern }) => pattern.test(line));
    if (store) return { id: store.id, name: store.name };
  }
  for (const line of lines) {
    const store = STORES.find(({ pattern }) => pattern.test(line));
    if (store) return { id: store.id, name: store.name };
  }
  return null;
}

function detectDate(lines: readonly string[]) {
  for (const line of [...lines].reverse()) {
    const match = /(?:^|\D)(\d{2})[./-](\d{2})[./-](\d{4}|\d{2})(?:\D|$)/u.exec(line) ?? /(?:^|\D)(\d{4})-(\d{2})-(\d{2})(?:\D|$)/u.exec(line);
    if (!match) continue;
    const [year, month, day] = match[1].length === 4 ? [match[1], match[2], match[3]]
      : [match[3].length === 2 ? `20${match[3]}` : match[3], match[2], match[1]];
    const iso = `${year}-${month}-${day}`;
    const date = new Date(`${iso}T00:00:00Z`);
    if (Number.isFinite(date.valueOf()) && date.toISOString().startsWith(iso) && Number(year) >= 2000) return iso;
  }
  return null;
}

function isService(line: string) {
  return SERVICE.some((pattern) => pattern.test(line));
}

const hasLetters = (text: string) => /\p{L}{2,}/u.test(text);
function cleanName(text: string) {
  return text.replace(/^\d{6,14}\s+/u, '').replace(/^(?:#|арт\.?)\s*\d+\s*/iu, '').replace(/\s+/gu, ' ').replace(/[\s.,:;*-]+$/u, '').trim();
}

function quantityFrom(match: RegExpExecArray) {
  const value = Number(match[1].replace(',', '.'));
  const decimalWeight = !Number.isInteger(value) || /[.,]\d{3}$/u.test(match[1]);
  const unit = match[2] ? unitOf(match[2]) : decimalWeight ? 'kg' : 'pcs';
  return { value, unit, unitPrice: money(match[3]), total: match[4] ? money(match[4]) : null };
}

type PrintedQuantity = ReturnType<typeof quantityFrom>;

function reconciles(quantity: PrintedQuantity, total: number) {
  const amount = Math.abs(quantity.value * quantity.unitPrice);
  const matches = (value: number) => Math.abs(Math.round(value * 100) - Math.round(Math.abs(total) * 100)) <= 1;
  // A receipt may print grams with the price per kilogram (or millilitres with the price per litre).
  return matches(amount) || ((quantity.unit === 'g' || quantity.unit === 'ml') && matches(amount / 1000));
}

function receiptRows(input: string | readonly OcrLine[]) {
  const source = typeof input === 'string' ? input.split(/\r?\n/u).map((text) => ({ text, confidence: undefined })) : input;
  const cyrillic = isCyrillicReceipt(source.map(({ text }) => text).join('\n'));
  return source.flatMap(({ text, confidence }) => normalizeReceiptNumbers(normalizeReceiptLine(text, cyrillic))
    // A printed tax group followed by another named, priced item marks a new row.
    .replace(/(\d[.,]\d{2}\s+[АБВГДЕМAB])\s+(?=\p{L}{2,}[^\n]*\d[.,]\d{2})/giu, '$1\n')
    .split('\n').filter(Boolean).map((line) => ({ text: line, confidence })));
}

export function parseReceiptText(input: string | readonly OcrLine[]): ParsedReceipt {
  const rows = receiptRows(input);
  const lines = rows.map(({ text }) => text);
  const store = detectStore(lines);
  const purchasedOn = detectDate(lines);
  const items: ReceiptLine[] = [];
  let total: number | null = null;
  let receiptDiscount = 0;
  let adjustmentBalance = 0;
  let hadAdjustment = false;
  let pendingName: Array<{ text: string; index: number }> = [];
  let pendingQuantity: PrintedQuantity | null = null;
  let quantitySource: number | null = null;
  let trailingItem: ReceiptLine | null = null;
  let discountTarget: ReceiptLine | null = null;
  let ended = false;

  function resetPending() {
    pendingName = [];
    pendingQuantity = null;
    quantitySource = null;
    trailingItem = null;
    discountTarget = null;
  }

  function confidenceAt(indices: readonly number[]) {
    const values = indices.flatMap((index) => rows[index].confidence ?? []);
    return values.length ? Math.min(...values) : undefined;
  }

  function adjust(name: string, quantity: PrintedQuantity | null, lineTotal: number | null) {
    hadAdjustment = true;
    const key = adjustmentKey(name);
    const candidates = items.filter((item) => adjustmentKey(item.name) === key);
    const exact = candidates.reverse().find((item) => item.total !== null && lineTotal !== null &&
      Math.abs(item.total - Math.abs(lineTotal)) < 0.01 &&
      (!quantity || (item.quantityUnit === quantity.unit && item.quantity === round3(Math.abs(quantity.value)))));
    adjustmentBalance -= Math.abs(lineTotal ?? 0);
    // Omit candidates with uncertain net quantities from the import. Keep
    // their signed amounts in the reconciliation with the printed total.
    for (const item of exact ? [exact] : candidates) {
      adjustmentBalance += (item.total ?? 0) - (item.discount ?? 0);
      items.splice(items.indexOf(item), 1);
    }
  }

  const push = (index: number, name: string, values: { quantity?: PrintedQuantity | null; total: number | null }) => {
    const correction = ADJUSTMENT.test(name);
    const cleaned = cleanName(name.replace(ADJUSTMENT, ''));
    const printed = values.quantity ?? null;
    const lineTotal = values.total ?? printed?.total ?? null;
    const sources = [index, ...pendingName.map((part) => part.index), ...(quantitySource === null ? [] : [quantitySource])];
    resetPending();
    if (correction || (printed && printed.value < 0) || (lineTotal !== null && lineTotal < 0)) {
      adjust(cleaned, printed, lineTotal);
      return;
    }
    if (!hasLetters(cleaned)) return;
    const packageAmount = packageAmountFromName(cleaned);
    const weighed = Boolean((printed && printed.unit !== 'pcs') || ((WEIGHED.test(cleaned) || SALE_END.test(cleaned)) && !packageAmount));
    const quantity = printed?.unit === 'pcs' && weighed ? null : printed;
    const uncertain: ReceiptField[] = [];
    if (quantity && lineTotal !== null && !reconciles(quantity, lineTotal)) {
      uncertain.push('quantity', 'total');
    }
    if (!quantity) uncertain.push('quantity');
    if (quantity?.unit === 'pcs' && !packageAmount && needsPackageReview(cleaned)) uncertain.push('package');
    if (lineTotal === null) uncertain.push('total');
    if (/[^\p{L}\d\s%.,"'«»()/+&-]/u.test(cleaned) || !/\p{L}{3,}/u.test(cleaned)) uncertain.push('name');
    const confidence = confidenceAt(sources);
    const item: ReceiptLine = {
      key: `line-${index}`, name: cleaned,
      quantity: quantity ? round3(quantity.value) : null,
      quantityUnit: quantity?.unit ?? null,
      packageAmount: weighed ? null : packageAmount, weighed,
      unitPrice: quantity?.unitPrice ?? null,
      total: lineTotal, discount: null, uncertain,
      ...(confidence === undefined ? {} : { confidence }),
    };
    items.push(item);
    discountTarget = item;
    if (!printed) trailingItem = item;
  };

  lines.forEach((line, index) => {
    if (ended) return;
    const totalMatch = TOTAL.exec(line);
    if (totalMatch) {
      if (items.length || hadAdjustment) {
        total = money(totalMatch[2]);
        ended = true;
      }
      resetPending();
      return;
    }
    if (DISCOUNT.test(line)) {
      const amount = MONEY_AT_END.exec(line);
      if (amount) {
        const value = Math.abs(money(amount[1]));
        if (discountTarget && !RECEIPT_DISCOUNT.test(line)) discountTarget.discount = value;
        else receiptDiscount += value;
      }
      resetPending();
      return;
    }
    if (!pendingName.length && /^-\d+[.,]\d{2}\s*(?:[АБВГДЕМAB])?$/iu.test(line)) {
      // A bare negative sum under an item is its discount.
      const value = Math.abs(money(line.replace(/[^\d.,-]/gu, '')));
      if (discountTarget) discountTarget.discount = value;
      else receiptDiscount += value;
      resetPending();
      return;
    }
    if (isService(line) || BARCODE.test(line) || (!MONEY_AT_END.test(line) && STORES.some(({ pattern }) => pattern.test(line)))) {
      // A store header or payment block must not glue onto the next product name.
      resetPending();
      return;
    }
    const quantity = QUANTITY_LINE.exec(line);
    if (quantity) {
      const parsed = quantityFrom(quantity);
      if (pendingName.length) {
        if (parsed.total !== null) {
          push(index, pendingName.map((part) => part.text).join(' '), { quantity: parsed, total: parsed.total });
        } else {
          pendingQuantity = parsed;
          quantitySource = index;
        }
      } else {
        const last = trailingItem;
        if (parsed.value < 0 || (parsed.total !== null && parsed.total < 0)) {
          adjust(discountTarget?.name ?? '', parsed, parsed.total ?? round3(parsed.value * parsed.unitPrice));
          resetPending();
          return;
        }
        // "Name 51,80" followed by "2 x 25,90": the quantity belongs to the line above.
        const next = lines[index + 1];
        const nextSum = next && MONEY_AT_END.exec(next);
        const couldBeNext = nextSum && !TOTAL.test(next) && !isService(next) &&
          !INLINE_QUANTITY.test(next.slice(0, nextSum.index).trim()) && reconciles(parsed, money(nextSum[1]));
        const matchesPrevious = last && store?.id !== 'varus' && parsed.value > 0 &&
            (!last.weighed || parsed.unit !== 'pcs') && last.total !== null && reconciles(parsed, last.total) &&
            (parsed.total === null || parsed.total === last.total);
        if (matchesPrevious && !couldBeNext) {
          last.quantity = round3(parsed.value);
          last.quantityUnit = parsed.unit;
          last.weighed ||= parsed.unit !== 'pcs';
          if (last.weighed) last.packageAmount = null;
          last.unitPrice = parsed.unitPrice;
          last.uncertain = last.uncertain.filter((field) => field !== 'quantity');
          if (parsed.unit === 'pcs' && !last.packageAmount && needsPackageReview(last.name)) last.uncertain.push('package');
          const confidence = rows[index].confidence;
          if (confidence !== undefined) last.confidence = Math.min(last.confidence ?? 100, confidence);
        } else if (!matchesPrevious && (parsed.total === null || couldBeNext)) {
          pendingQuantity = parsed;
          quantitySource = index;
        }
        trailingItem = null;
        if (pendingQuantity) discountTarget = null;
      }
      return;
    }
    const trailingQuantity = INLINE_QUANTITY.exec(line);
    if (trailingQuantity && hasLetters(line.slice(0, trailingQuantity.index))) {
      // "Кефір 900г   2 шт x 32,50" with the sum on the next line.
      pendingName = [...pendingName, { text: line.slice(0, trailingQuantity.index), index }].slice(-3);
      pendingQuantity = quantityFrom(trailingQuantity);
      quantitySource = index;
      trailingItem = null;
      discountTarget = null;
      return;
    }
    const sum = MONEY_AT_END.exec(line);
    const before = sum ? line.slice(0, sum.index).trim() : line;
    if (sum && hasLetters(before) && /\d[.,]\d{2}$/u.test(line) && WRAPPED_UNIT.test(lines[index + 1] ?? '')) {
      // The litre/weight unit wrapped after a decimal pack size. Its price is still below this line.
      pendingName = [...pendingName, { text: line, index }].slice(-3);
      trailingItem = null;
      discountTarget = null;
      return;
    }
    if (sum && hasLetters(before)) {
      // "Name   2 x 25,90   51,80" on one line.
      const inline = INLINE_QUANTITY.exec(before);
      const nameText = inline ? before.slice(0, inline.index) : before;
      const quantityValues = inline ? quantityFrom(inline) : pendingQuantity;
      push(index, [...pendingName.map((part) => part.text), nameText].join(' '), { quantity: quantityValues, total: money(sum[1]) });
      return;
    }
    if (sum && !hasLetters(before) && pendingName.length) {
      push(index, [...pendingName.map((part) => part.text), before].join(' '), { quantity: pendingQuantity, total: money(sum[1]) });
      return;
    }
    trailingItem = null;
    discountTarget = null;
    const last = pendingName.at(-1);
    if (last && /\d$/u.test(last.text.trim()) && WRAPPED_UNIT.test(line)) {
      const symbol = line.toLowerCase();
      pendingName = [...pendingName, { text: symbol === 'r' ? 'г' : symbol === 'n' ? 'л' : line, index }].slice(-3);
      return;
    }
    if (hasLetters(line)) {
      // Long names wrap onto at most two more lines.
      pendingName = [...pendingName, { text: line, index }].slice(-3);
    }
  });

  const linesTotal = Math.round(items.reduce((sum, item) => sum + (item.total ?? 0) - (item.discount ?? 0), 0) * 100 + (adjustmentBalance - receiptDiscount) * 100) / 100;
  const warnings: ParsedReceipt['warnings'] = [];
  if (hadAdjustment) warnings.push('adjusted-items');
  if (!items.length) warnings.push('no-lines');
  if (total === null) warnings.push('no-total');
  else if (Math.abs(total - linesTotal) > 0.05) warnings.push('total-mismatch');
  return { store, purchasedOn, lines: items, total, receiptDiscount: receiptDiscount ? Math.round(receiptDiscount * 100) / 100 : null, linesTotal, warnings };
}
