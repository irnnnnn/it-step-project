// Parses the text of a Ukrainian supermarket receipt (typed or recognised by OCR) into purchase lines.
// It only reports what the text states: a missing quantity, price or date stays null.
// Service lines (tax, payment, card, fiscal ids, change, totals) are never turned into products,
// and they are not kept in the result either.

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
  /** Count of packages, or weight in kg for weighed goods. */
  quantity: number | null;
  quantityUnit: 'pcs' | 'kg' | null;
  /** Size of one package taken from the name, e.g. "900г" or "10шт". */
  packageAmount: ReceiptAmount | null;
  weighed: boolean;
  unitPrice: number | null;
  /** Line sum as printed, before a discount printed on its own line. */
  total: number | null;
  /** Discount attributed to this line (positive number). */
  discount: number | null;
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
  ur(/\b(invoice|receipt|дякуємо|спасибі|thank|бонус|бали|балів|картка\s+лояльн|www\.|https?:|\.ua\b|qr)\b/iu),
  /^[-=_*.~\s]+$/u,
];
const TOTAL = ur(/^(сума|разом|всього|до\s+сплати|підсумок|итого|total)\b[^\d-]*(-?\d+[.,]\d{2})/iu);
const ADJUSTMENT = /^(?:сторно|скасован\p{L}*|скасування|повернення|корекція|void|cancelled|canceled|refund)(?![\p{L}\d])\s*[:—-]?\s*/iu;
const DISCOUNT = ur(/^(знижка|знижки|дисконт|акція|акц\.?|скидка|discount)\b/iu);
// Tax group letter printed after a line sum: "38,90 А".
const MONEY_AT_END = /(-?\d{1,6}[.,]\d{2})\s*(?:грн\.?|uah|₴)?\s*(?:[АБВГДЕМAB]|\*)?\s*$/iu;
const QUANTITY_LINE = /^(-?\d{1,4}(?:[.,]\d{1,3})?)\s*(кг|kg|шт\.?|pcs|г|л)?\s*[xх×*]\s*(\d{1,6}[.,]\d{2})(?:\s*=?\s*(-?\d{1,6}[.,]\d{2}))?\s*(?:[АБВГДЕМAB]|\*)?\s*$/iu;
const BARCODE = /^(?:#|арт\.?|артикул|код)?\s*:?\s*\d{6,14}\s*$/iu;

const money = (text: string) => Math.round(Number(text.replace(',', '.')) * 100) / 100;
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
      .replace(/(?<=\p{L})0(?=\p{L})/gu, 'О').replace(/(?<=\p{L})3(?=\p{L})/gu, 'з');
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

/** Package size from a product name: "900Г", "0,5л", "1.5 L", "10шт", "2x200г". */
export function packageAmountFromName(name: string): ReceiptAmount | null {
  const multi = ur(/(\d{1,3})\s*[xх×*]\s*(\d+(?:[.,]\d+)?)\s*(г|гр|g|кг|kg|мл|ml|л|l)\b/iu).exec(name);
  const single = /(?:^|[^\d%.,])(\d+(?:[.,]\d+)?)\s*(г|гр|g|кг|kg|мл|ml|л|l|шт|pcs)\.?(?![\p{L}\d])/iu.exec(name);
  const unitOf = (text: string): ReceiptAmountUnit => {
    const unit = text.toLowerCase();
    if (unit === 'г' || unit === 'гр' || unit === 'g') return 'g';
    if (unit === 'кг' || unit === 'kg') return 'kg';
    if (unit === 'мл' || unit === 'ml') return 'ml';
    if (unit === 'л' || unit === 'l') return 'l';
    return 'pcs';
  };
  if (multi) {
    const value = Number(multi[2].replace(',', '.')) * Number(multi[1]);
    return value > 0 ? { value: round3(value), unit: unitOf(multi[3]) } : null;
  }
  if (!single) return null;
  const value = Number(single[1].replace(',', '.'));
  return value > 0 ? { value: round3(value), unit: unitOf(single[2]) } : null;
}

const WEIGHED = ur(/\b(ваг|вагов\p{L}*|на\s+вагу|кг)\b/iu);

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
  const unit = match[2]?.toLowerCase().replace('.', '');
  const weighed = unit === 'кг' || unit === 'kg' || (!unit && !Number.isInteger(value));
  return { value, weighed, unitPrice: money(match[3]), total: match[4] ? money(match[4]) : null };
}

export function parseReceiptText(text: string): ParsedReceipt {
  const cyrillic = isCyrillicReceipt(text);
  const lines = text.split(/\r?\n/u).map((line) => normalizeReceiptLine(line, cyrillic)).filter(Boolean);
  const store = detectStore(lines);
  const purchasedOn = detectDate(lines);
  const items: ReceiptLine[] = [];
  let total: number | null = null;
  let receiptDiscount = 0;
  let adjustmentBalance = 0;
  let hadAdjustment = false;
  let pendingName: string[] = [];
  let pendingQuantity: ReturnType<typeof quantityFrom> | null = null;
  let ended = false;

  function adjust(name: string, quantity: ReturnType<typeof quantityFrom> | null, lineTotal: number | null) {
    hadAdjustment = true;
    const key = name.toLowerCase();
    const candidates = items.filter((item) => item.name.toLowerCase() === key);
    const exact = candidates.reverse().find((item) => item.total !== null && lineTotal !== null &&
      Math.abs(item.total - Math.abs(lineTotal)) < 0.01 &&
      (!quantity || item.quantity === round3(Math.abs(quantity.value))));
    adjustmentBalance -= Math.abs(lineTotal ?? 0);
    // Omit candidates with uncertain net quantities from the import. Keep
    // their signed amounts in the reconciliation with the printed total.
    for (const item of exact ? [exact] : candidates) {
      adjustmentBalance += (item.total ?? 0) - (item.discount ?? 0);
      items.splice(items.indexOf(item), 1);
    }
  }

  const push = (index: number, name: string, values: { quantity?: ReturnType<typeof quantityFrom> | null; total: number | null }) => {
    const correction = ADJUSTMENT.test(name);
    const cleaned = cleanName(name.replace(ADJUSTMENT, ''));
    const quantity = values.quantity ?? null;
    const lineTotal = values.total ?? quantity?.total ?? null;
    if (correction || (quantity && quantity.value < 0) || (lineTotal !== null && lineTotal < 0)) {
      adjust(cleaned, quantity, lineTotal);
      return;
    }
    if (!hasLetters(cleaned)) return;
    const packageAmount = packageAmountFromName(cleaned);
    const weighed = Boolean(quantity?.weighed || (WEIGHED.test(cleaned) && !packageAmount));
    const uncertain: ReceiptField[] = [];
    if (quantity && lineTotal !== null && Math.abs(quantity.value * quantity.unitPrice - lineTotal) > 0.02 + lineTotal * 0.01) {
      uncertain.push('quantity', 'total');
    }
    if (!quantity && weighed) uncertain.push('quantity');
    if (lineTotal === null) uncertain.push('total');
    if (/[^\p{L}\d\s%.,"'«»()/+&-]/u.test(cleaned) || !/\p{L}{3,}/u.test(cleaned)) uncertain.push('name');
    items.push({
      key: `line-${index}`, name: cleaned,
      quantity: quantity ? round3(quantity.value) : weighed ? null : 1,
      quantityUnit: quantity ? (quantity.weighed ? 'kg' : 'pcs') : weighed ? null : 'pcs',
      packageAmount: weighed ? null : packageAmount, weighed,
      unitPrice: quantity?.unitPrice ?? (lineTotal !== null && !weighed ? lineTotal : null),
      total: lineTotal, discount: null, uncertain,
    });
  };

  lines.forEach((line, index) => {
    if (ended) return;
    const totalMatch = TOTAL.exec(line);
    if (totalMatch) {
      if (items.length || hadAdjustment) {
        total = money(totalMatch[2]);
        ended = true;
      }
      pendingName = [];
      return;
    }
    if (DISCOUNT.test(line)) {
      const amount = MONEY_AT_END.exec(line);
      if (amount) {
        const value = Math.abs(money(amount[1]));
        const last = items.at(-1);
        if (last && last.discount === null && pendingName.length === 0) last.discount = value;
        else receiptDiscount += value;
      }
      return;
    }
    if (!pendingName.length && /^-\d+[.,]\d{2}\s*(?:[АБВГДЕМAB])?$/iu.test(line)) {
      // A bare negative sum under an item is its discount.
      const last = items.at(-1);
      if (last && last.discount === null) last.discount = Math.abs(money(line.replace(/[^\d.,-]/gu, '')));
      return;
    }
    if (isService(line) || BARCODE.test(line) || (!MONEY_AT_END.test(line) && STORES.some(({ pattern }) => pattern.test(line)))) {
      // A store header or payment block must not glue onto the next product name.
      pendingName = [];
      return;
    }
    const quantity = QUANTITY_LINE.exec(line);
    if (quantity) {
      const parsed = quantityFrom(quantity);
      if (pendingName.length) {
        if (parsed.total !== null) {
          push(index, pendingName.join(' '), { quantity: parsed, total: parsed.total });
          pendingName = [];
          pendingQuantity = null;
        } else pendingQuantity = parsed;
      } else {
        const last = items.at(-1);
        // "Name 51,80" followed by "2 x 25,90": the quantity belongs to the line above.
        if (last && last.uncertain.includes('quantity') && parsed.total === null &&
            last.total !== null && Math.abs(parsed.value * parsed.unitPrice - last.total) <= 0.02 + last.total * 0.01) {
          last.quantity = round3(parsed.value);
          last.quantityUnit = parsed.weighed ? 'kg' : 'pcs';
          last.weighed ||= parsed.weighed;
          if (last.weighed) last.packageAmount = null;
          last.unitPrice = parsed.unitPrice;
          last.uncertain = last.uncertain.filter((field) => field !== 'quantity');
        } else pendingQuantity = parsed;
      }
      return;
    }
    const trailingQuantity = /(-?\d{1,4}(?:[.,]\d{1,3})?)\s*(кг|kg|шт\.?)?\s*[xх×*]\s*(\d{1,6}[.,]\d{2})\s*$/iu.exec(line);
    if (trailingQuantity && hasLetters(line.slice(0, trailingQuantity.index))) {
      // "Кефір 900г   2 шт x 32,50" with the sum on the next line.
      pendingName = [...pendingName, line.slice(0, trailingQuantity.index)].slice(-3);
      pendingQuantity = quantityFrom(trailingQuantity);
      return;
    }
    const sum = MONEY_AT_END.exec(line);
    const before = sum ? line.slice(0, sum.index).trim() : line;
    if (sum && hasLetters(before)) {
      // "Name   2 x 25,90   51,80" on one line.
      const inline = /(-?\d{1,4}(?:[.,]\d{1,3})?)\s*(кг|kg|шт\.?)?\s*[xх×*]\s*(\d{1,6}[.,]\d{2})\s*=?\s*$/iu.exec(before);
      const nameText = inline ? before.slice(0, inline.index) : before;
      const quantityValues = inline ? quantityFrom(inline) : pendingQuantity;
      push(index, [...pendingName, nameText].join(' '), { quantity: quantityValues, total: money(sum[1]) });
      pendingName = [];
      pendingQuantity = null;
      return;
    }
    if (sum && !hasLetters(before) && pendingName.length) {
      push(index, pendingName.join(' '), { quantity: pendingQuantity, total: money(sum[1]) });
      pendingName = [];
      pendingQuantity = null;
      return;
    }
    if (hasLetters(line)) {
      // Long names wrap onto at most two more lines.
      pendingName = pendingName.length >= 3 ? [line] : [...pendingName, line];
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
