// Receipt parsing and catalog matching on already recognised text (synthetic receipts, no real data).
// This is not an OCR test: OCR is measured separately in tests/receipts/ocrAccuracy.mjs on rendered images.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeReceiptLine, packageAmountFromName, parseReceiptText } from '../src/lib/receipts/parse.ts';
import { isNonFoodName, matchReceiptName, preselectReceiptLine, receiptReviewMatch, receiptStock } from '../src/lib/receipts/match.ts';
import { buildReceiptLots, isValidReceiptDraft, receiptAcquiredOn, receiptFingerprint, receiptLineKeys, receiptLotId } from '../src/lib/receipts/importPlan.ts';
import { checkReceiptImage } from '../src/lib/receipts/ocr.ts';
import { mergeReceiptPages, orderReceiptLines } from '../src/lib/receipts/ocrLayout.ts';
import { readPantryLot } from '../src/lib/pantryLots.ts';

const fixture = (name) => readFileSync(new URL(`./fixtures/receipts/${name}.txt`, import.meta.url), 'utf8');
const summary = (text) => parseReceiptText(text).lines.map((line) => {
  const match = matchReceiptName(line.name);
  return [match.kind === 'non-food' ? 'non-food' : match.ingredientId ?? match.kind, receiptStock(line)];
});
const g = (quantity) => ({ quantity, unit: 'g' });
const kg = (quantity) => ({ quantity, unit: 'kg' });
const l = (quantity) => ({ quantity, unit: 'l' });
const pcs = (quantity) => ({ quantity, unit: 'pcs' });

const expected = {
  'atb-style': { store: 'atb', date: '2026-12-13', total: 307.74, items: [
    ['milk', g(900)], ['chicken_fillet', kg(0.812)], ['potato', kg(1.456)], ['eggs', null], ['sour_cream', null], ['non-food', null]] },
  'silpo-style': { store: 'silpo', date: '2026-12-10', total: 318.28, items: [
    ['milk', null], ['kefir', g(1800)], ['bananas', kg(1.234)], ['cottage_cheese', null], ['white_bread', null], ['non-food', null]] },
  'novus-style': { store: 'novus', date: '2026-12-09', total: 433.62, items: [
    ['buckwheat', kg(1)], ['rice', g(1800)], ['oil', l(0.85)], ['sugar', kg(1)], ['pasta', g(1200)], ['non-food', pcs(1)]] },
  'varus-style': { store: 'varus', date: '2026-12-11', total: 153.42, items: [
    ['potato', kg(0.756)], ['onion', kg(2)], ['carrot', kg(0.512)], ['butter', g(200)]] },
  'tavria-style': { store: 'tavria', date: '2026-12-08', total: 306.04, items: [
    ['cherry_tomatoes', g(250)], ['cucumber', kg(0.64)], ['apples', kg(1.12)], ['ambiguous', g(720)], ['non-food', { quantity: 75, unit: 'ml' }]] },
  'english-mixed': { store: 'metro', date: '2026-12-05', total: 414.9, items: [
    ['chicken_fillet', kg(1)], ['bananas', kg(1.05)], ['mozzarella', g(250)], ['none', l(1.5)]] },
  'ocr-noisy': { store: 'atb', date: '2026-12-12', total: 198.12, items: [
    ['milk', g(900)], ['eggs', null], ['chicken_fillet', kg(0.504)], ['non-food', null]] },
  'fora-style': { store: 'fora', date: '2026-12-10', total: 126.9, items: [
    ['milk', g(1800)], ['potato', kg(0.75)], ['buckwheat', null], ['non-food', null]] },
  'auchan-style': { store: 'auchan', date: '2026-12-12', total: 148.44, warnings: ['adjusted-items'], items: [
    ['chicken_fillet', g(812)], ['milk', { quantity: 800, unit: 'ml' }]] },
};

for (const [name, want] of Object.entries(expected)) {
  test(`parses and matches the ${name} receipt`, () => {
    const receipt = parseReceiptText(fixture(name));
    assert.equal(receipt.store?.id, want.store);
    assert.equal(receipt.purchasedOn, want.date);
    assert.equal(receipt.total, want.total);
    assert.equal(receipt.linesTotal, want.total, 'line sums minus discounts add up to the printed total');
    assert.deepEqual(receipt.warnings, want.warnings ?? []);
    assert.deepEqual(summary(fixture(name)), want.items);
  });
}

test('requested abbreviations map to stable catalog ids', () => {
  const cases = { 'МОЛОКО 2.5% 900Г': 'milk', 'ФІЛЕ КУР ОХОЛ': 'chicken_fillet', 'КАРТОПЛЯ ВАГ': 'potato', 'ЯЙЦЯ С1 10ШТ': 'eggs',
    'СМЕТАНА 15% 350Г': 'sour_cream', 'МАСЛО ВЕРШК 82% 200Г': 'butter', 'ОЛІЯ СОНЯШН РАФ 0,85Л': 'oil' };
  for (const [name, id] of Object.entries(cases)) {
    const match = matchReceiptName(name);
    assert.equal(match.ingredientId, id, name);
    assert.equal(match.kind, 'exact', name);
  }
});

test('ambiguous or unknown names are never forced onto one product', () => {
  const yogurt = matchReceiptName('ЙОГУРТ ГРЕЦЬКИЙ 2% 180Г');
  assert.equal(yogurt.kind, 'ambiguous');
  assert.equal(yogurt.ingredientId, null);
  assert.deepEqual(yogurt.candidates.map(({ ingredientId }) => ingredientId).sort(), ['greek_yogurt', 'yogurt']);
  const cheese = matchReceiptName('СИР 200Г');
  assert.ok(cheese.kind === 'ambiguous' && cheese.candidates.length > 1, 'plain «сир» has several readings');
  const cottage = matchReceiptName('Сир кисломолочний 5% 350г');
  assert.equal(cottage.kind, 'probable', 'a descriptive word decides, but the line stays marked for checking');
  assert.equal(cottage.ingredientId, 'cottage_cheese');
  assert.equal(matchReceiptName('КАВА МЕЛЕНА 250Г').ingredientId, 'ground_coffee');
  for (const name of ['Coca-Cola 1,5L', 'ЖУВАЛЬНА ГУМКА МЕНТОЛ']) assert.equal(matchReceiptName(name).ingredientId, null, name);
});

test('non-food goods are recognised and never matched to food', () => {
  for (const name of ['ПАКЕТ МАЙКА', 'Серветки паперові 100шт', 'ЗУБНА ПАСТА 75МЛ', 'ЦИГАРКИ СИНТЕТИЧНІ', 'ПОРОШОК ПРАЛЬНИЙ 3КГ', 'МИЛО РІДКЕ 500МЛ']) {
    assert.ok(isNonFoodName(name), name);
    assert.equal(matchReceiptName(name).kind, 'non-food', name);
  }
  assert.equal(isNonFoodName('МОЛОКО 2,5% 900Г ПАКЕТ'), false, 'packaging after a food name is not a non-food item');
  assert.equal(matchReceiptName('Вода питна 5л').kind, 'non-food', 'household water is not stored as food');
});

test('amounts keep the printed unit: grams are never turned into millilitres', () => {
  assert.deepEqual(receiptStock({ quantity: 1, quantityUnit: 'pcs', packageAmount: { value: 900, unit: 'g' }, weighed: false }), g(900));
  assert.deepEqual(receiptStock({ quantity: 2, quantityUnit: 'pcs', packageAmount: { value: 0.5, unit: 'l' }, weighed: false }), l(1));
  assert.deepEqual(receiptStock({ quantity: 0.812, quantityUnit: 'kg', packageAmount: null, weighed: true }), kg(0.812));
  assert.deepEqual(receiptStock({ quantity: 3, quantityUnit: 'pcs', packageAmount: null, weighed: false }), pcs(3));
  assert.equal(receiptStock({ quantity: null, quantityUnit: null, packageAmount: null, weighed: true }), null, 'unknown weight stays unknown');
  assert.deepEqual(packageAmountFromName('Йогурт 4x125г'), g(500).quantity === 500 ? { value: 500, unit: 'g' } : null);
  assert.deepEqual(packageAmountFromName('Сік 1,5 L'), { value: 1.5, unit: 'l' });
  assert.equal(packageAmountFromName('Молоко 3,2%'), null, 'a fat percentage is not a pack size');
});

test('service lines, payment and fiscal data never become products', () => {
  const receipt = parseReceiptText([
    'ТОВ "ТЕСТ"', 'ФН 1234567890', 'ПН 000000000000', 'ЧЕК № 15', 'Касир 03', 'вул. Тестова, 5',
    'ХЛІБ ЖИТНІЙ 400Г 30,00 А', 'ПДВ А 20% 5,00', 'Сума 30,00', 'VISA ****1234', 'RRN 123456789012', 'Решта 0,00', 'www.example.ua', '',
  ].join('\n'));
  assert.deepEqual(receipt.lines.map(({ name }) => name), ['ХЛІБ ЖИТНІЙ 400Г']);
  assert.equal(receipt.total, 30);
  const json = JSON.stringify(receipt);
  for (const secret of ['1234', '1234567890', '123456789012', 'example']) assert.ok(!json.includes(secret), secret);
});

test('missing data stays missing and suspicious values are flagged', () => {
  const receipt = parseReceiptText('БАНАНИ ВАГ 45,00\nЯБЛУКА 2 x 30,00 70,00\n');
  const bananas = receipt.lines.find(({ name }) => name.startsWith('БАНАНИ'));
  assert.equal(bananas.quantity, null, 'a weighed line without its weight has no invented weight');
  assert.ok(bananas.uncertain.includes('quantity'));
  assert.equal(receipt.purchasedOn, null);
  assert.equal(receipt.total, null);
  assert.deepEqual(receipt.warnings, ['no-total']);
  const apples = receipt.lines.find(({ name }) => name.startsWith('ЯБЛУКА'));
  assert.deepEqual(apples.uncertain, ['quantity', 'total'], '2 × 30 is not 70');
  const mismatch = parseReceiptText('СИР 50,00\nМОЛОКО 40,00\nСУМА 100,00');
  assert.deepEqual(mismatch.warnings, ['total-mismatch']);
});

test('discounts attach to their line and decimal commas are read correctly', () => {
  const receipt = parseReceiptText(fixture('tavria-style'));
  const cucumber = receipt.lines.find(({ name }) => name.startsWith('ОГІРКИ'));
  assert.equal(cucumber.discount, 5.06);
  assert.equal(cucumber.quantity, 0.64);
  assert.equal(cucumber.unitPrice, 79);
});

test('OCR look-alikes are repaired only on Cyrillic receipts', () => {
  assert.equal(normalizeReceiptLine('MOJIOKO 2.5% 900r', true), 'МОЛОКО 2.5% 900г');
  assert.equal(normalizeReceiptLine('ФІЛЕ KYP ОХ0Л', true), 'ФІЛЕ КУР ОХОЛ');
  assert.equal(normalizeReceiptLine('1 x 4O,5O 4O,5O A', true), '1 x 40,50 40,50 A');
  assert.equal(normalizeReceiptLine('Cyma 318, 28', true), 'Сума 318,28');
  assert.equal(normalizeReceiptLine('Coca-Cola 1,5L', true), 'Coca-Cola 1,5L', 'a genuine Latin brand stays as printed');
  assert.equal(normalizeReceiptLine('Mozzarella 125g', false), 'Mozzarella 125g');
});

test('receipt lots get deterministic ids, the receipt date and no invented values', async () => {
  const receipt = parseReceiptText(fixture('atb-style'));
  const fingerprint = await receiptFingerprint(receipt);
  assert.equal(fingerprint, await receiptFingerprint(parseReceiptText(fixture('atb-style').replace('ФІЛЕ КУР ОХОЛ', 'ФIЛЕ KУР ОХ0Л'))),
    'a slightly different OCR reading of the same receipt is the same purchase');
  assert.notEqual(fingerprint, await receiptFingerprint(parseReceiptText(fixture('silpo-style'))));
  const drafts = [
    { ingredientId: 'milk', name: 'МОЛОКО', quantity: 900, unit: 'ml', expiresOn: null },
    { ingredientId: 'milk', name: 'МОЛОКО', quantity: 900, unit: 'ml', expiresOn: '2026-12-20' },
    { ingredientId: null, name: 'Хліб домашній', quantity: 1, unit: 'pcs', expiresOn: null },
  ];
  assert.deepEqual(receiptLineKeys(drafts), ['milk#1', 'milk#2', 'name:хліб домашній#1']);
  const now = new Date('2026-12-14T10:00:00.000Z');
  const lots = await buildReceiptLots(drafts, fingerprint, '0', receiptAcquiredOn(receipt.purchasedOn, '2026-12-14'), now);
  assert.deepEqual(lots.map(({ id }) => id), await buildReceiptLots(drafts, fingerprint, '0', '2026-12-13', now).then((same) => same.map(({ id }) => id)));
  assert.equal(new Set(lots.map(({ id }) => id)).size, 3);
  for (const lot of lots) {
    assert.match(lot.id, /^purchase-[a-f0-9]{64}$/);
    assert.deepEqual(readPantryLot(lot), lot);
    assert.equal(lot.acquiredOn, '2026-12-13');
    assert.equal(lot.openedOn, null);
    assert.equal(lot.note, null);
  }
  assert.equal(lots[0].expiresOn, null);
  assert.equal(lots[2].customProductId, lots[2].id);
  const again = await buildReceiptLots(drafts, fingerprint, 'second-import', '2026-12-13', now);
  assert.ok(again.every(({ id }) => !lots.some((lot) => lot.id === id)), 'a deliberate second import gets new ids');
  assert.notEqual(await receiptLotId(fingerprint, 'milk#1', '0'), await receiptLotId(fingerprint, 'milk#2', '0'));
});

test('purchase dates in the future and invalid drafts are rejected', () => {
  assert.equal(receiptAcquiredOn('2026-12-20', '2026-12-14'), null);
  assert.equal(receiptAcquiredOn(null, '2026-12-14'), null);
  assert.equal(receiptAcquiredOn('2026-12-14', '2026-12-14'), '2026-12-14');
  assert.equal(isValidReceiptDraft({ ingredientId: 'milk', name: '', quantity: 0, unit: 'ml', expiresOn: null }), false);
  assert.equal(isValidReceiptDraft({ ingredientId: 'water', name: '', quantity: 1, unit: 'l', expiresOn: null }), false);
  assert.equal(isValidReceiptDraft({ ingredientId: null, name: '  ', quantity: 1, unit: 'pcs', expiresOn: null }), false);
  assert.equal(isValidReceiptDraft({ ingredientId: 'milk', name: '', quantity: 1, unit: 'l', expiresOn: '2026-02-30' }), false);
  assert.equal(isValidReceiptDraft({ ingredientId: 'milk', name: '', quantity: 1, unit: 'l', expiresOn: '2026-12-30' }), true);
});

test('only JPEG, PNG and WebP images up to 15 MB are accepted', () => {
  assert.equal(checkReceiptImage({ type: 'image/jpeg', size: 3_000_000 }), null);
  assert.equal(checkReceiptImage({ type: 'image/webp', size: 1 }), null);
  assert.equal(checkReceiptImage({ type: 'image/heic', size: 1000 }), 'type');
  assert.equal(checkReceiptImage({ type: 'application/pdf', size: 1000 }), 'type');
  assert.equal(checkReceiptImage({ type: 'image/png', size: 0 }), 'empty');
  assert.equal(checkReceiptImage({ type: 'image/png', size: 16 * 1024 * 1024 }), 'size');
});

test('named refunds and explicit cancellations never add pantry lots', () => {
  const result = parseReceiptText(fixture('adjustment-style'));
  assert.equal(result.total, 170);
  assert.equal(result.linesTotal, 170);
  assert.deepEqual(result.warnings, ['adjusted-items']);
  assert.deepEqual(summary(fixture('adjustment-style')), [
    ['chicken_fillet', kg(0.5)], ['potato', kg(0.5)], ['sour_cream', null], ['eggs', pcs(20)],
  ]);

  const partial = parseReceiptText([
    'АТБ', 'КЕФІР 900Г 2 x 40,00 80,00', 'КЕФІР 900Г', '−1 x 40,00 −40,00',
    'ЯБЛУКА 30,00', 'СКАСУВАННЯ ЯБЛУКА 30,00', 'МОЛОКО 1Л -45,00', 'СУМА -5,00',
  ].join('\n'));
  assert.equal(partial.lines.length, 0);
  assert.equal(partial.total, -5);
  assert.equal(partial.linesTotal, -5);
  assert.ok(partial.warnings.includes('adjusted-items'));
});

test('OCR splits priced items joined on one line and aligns separate amount columns', () => {
  const fragment = (text, confidence, x0, x1, y0) => ({ text, confidence, bbox: { x0, x1, y0, y1: y0 + 20 } });
  const lines = orderReceiptLines([
    fragment('2 x 25,00 50,00 А', 91, 540, 740, 11),
    fragment('0,8 кг x 20,00 16,00 А', 69, 520, 740, 36),
    fragment('МОЛОКО 1Л', 95, 10, 450, 10),
    fragment('КАРТОПЛЯ МИТА', 97, 10, 460, 35),
    fragment('ЯБЛУКА', 92, 10, 175, 60),
    fragment('ГРУШІ 1 x 22,00 22,00 А', 91, 210, 740, 60),
  ]);
  assert.deepEqual(lines.map(({ confidence }) => confidence), [91, 69, 92, 91]);
  const receipt = parseReceiptText(lines.slice(0, 2));
  assert.deepEqual(receipt.lines.map(receiptStock), [l(2), kg(0.8)]);
  assert.equal(receiptReviewMatch(receipt.lines[0]).ingredientId, 'milk');
  assert.deepEqual(receiptReviewMatch(receipt.lines[1]).candidates.map(({ ingredientId }) => ingredientId), ['potato']);
  assert.equal(receiptReviewMatch(receipt.lines[1]).ingredientId, null);
  const joined = parseReceiptText('МОЛОКО 1Л 1 x 40,00 40,00 А КАРТОПЛЯ 0,500 x 20,00 10,00 А');
  assert.deepEqual(joined.lines.map(({ name, total }) => [name, total]), [['МОЛОКО 1Л', 40], ['КАРТОПЛЯ', 10]]);
  assert.deepEqual(joined.lines.map(receiptStock), [l(1), kg(0.5)]);
});

test('confidence follows wrapped lines and detached quantity without crossing headers', () => {
  const receipt = parseReceiptText([
    { text: 'ФОРА', confidence: 99 }, { text: 'МАГАЗИН № 123', confidence: 99 },
    { text: 'МОЛОКО', confidence: 97 }, { text: '2,5% 1Л 50,00 А', confidence: 83 }, { text: '2 шт × 25,00', confidence: 65 },
    { text: 'БАНАНИ ВАГ 30,00 А', confidence: 98 }, { text: '0,500 кг × 18,00', confidence: 99 },
    { text: 'СПИСАНО БОНУСІВ 5,00', confidence: 85 }, { text: 'ГРЕЧКА 1КГ 45,00 А', confidence: 97 },
  ]);
  assert.deepEqual(receipt.lines.map(({ name, confidence }) => [name, confidence]), [
    ['МОЛОКО 2,5% 1Л', 65], ['БАНАНИ ВАГ', 98], ['ГРЕЧКА 1КГ', 97],
  ]);
  assert.deepEqual(receipt.lines.map(receiptStock), [l(2), null, null]);
  assert.equal(receipt.lines[2].packageAmount.value, 1);
  assert.equal(receipt.lines[2].unitPrice, null);
  const adjusted = parseReceiptText(fixture('auchan-style'));
  assert.equal(adjusted.receiptDiscount, 5);
  assert.equal(adjusted.lines[1].discount, null);
  assert.deepEqual(parseReceiptText('СІК 750 мл × 80,00 60,00 А').lines.map(receiptStock), [{ quantity: 750, unit: 'ml' }]);
  assert.deepEqual(parseReceiptText('КАРТОПЛЯ ВАГ 1,000 × 25,00 25,00 А').lines.map(receiptStock), [kg(1)]);
  const ambiguous = parseReceiptText('СІЛЬПО\nМОЛОКО 1Л 30,00 А\n2 x 15,00\nКЕФІР 1Л 30,00 А');
  assert.deepEqual(ambiguous.lines.map(receiptStock), [null, null], 'an amount matching both adjacent items is not assigned by guessing');
  const cancelled = parseReceiptText('МОЛОКО 1Л 2 x 20,00 40,00 А\n-2 x 20,00 -40,00 А\nСУМА 0,00');
  assert.equal(cancelled.lines.length, 0);
  assert.equal(cancelled.linesTotal, 0);
});

test('mixed letters and abbreviations resolve, damaged or merged names need a choice', () => {
  for (const [name, id] of [['MОЛOКO', 'milk'], ['KAPTОПЛЯ мита', 'potato'], ['ГРEЧК', 'buckwheat']]) {
    assert.equal(matchReceiptName(name).ingredientId, id);
  }
  for (const [name, id] of [['ГРЕЧКЯ', 'buckwheat'], ['КАРТОЛЯ', 'potato'], ['ФІЛЄ КУР ОХОЛ', 'chicken_fillet']]) {
    const match = matchReceiptName(name);
    assert.equal(match.ingredientId, null);
    assert.equal(match.candidates[0].ingredientId, id);
  }
  const merged = matchReceiptName('КАРТОПЛЯ ЯБЛУКА');
  assert.equal(merged.ingredientId, null);
  assert.deepEqual(merged.candidates.map(({ ingredientId }) => ingredientId).sort(), ['apples', 'potato']);
  assert.equal(matchReceiptName('СОЄВЕ МОЛОКО').ingredientId, 'soy_drink');
});

test('explicitly unknown quantities round-trip without a unit or repeated lot id', async () => {
  const receipt = parseReceiptText('ФОРА\nГРЕЧКА 1КГ 45,00 А\nСУМА 45,00');
  const draft = { ingredientId: 'buckwheat', name: 'ГРЕЧКА', quantity: null, unit: null, expiresOn: null };
  assert.ok(isValidReceiptDraft(draft));
  assert.ok(!isValidReceiptDraft({ ...draft, unit: 'kg' }));
  const fingerprint = await receiptFingerprint(receipt);
  assert.equal(fingerprint, await receiptFingerprint({ ...receipt, lines: [{ ...receipt.lines[0], quantity: 1 }] }));
  const [lot] = await buildReceiptLots([draft], fingerprint, '0', null, new Date('2026-12-14T12:00:00Z'));
  assert.deepEqual(readPantryLot(lot).stock, { quantity: null, unit: null });
  assert.equal(lot.id, await receiptLotId(fingerprint, 'buckwheat#1', '0'));
});

test('overlapping long receipt bands combine one physical row and retain adjacent identical purchases', () => {
  const line = (text, y, confidence = 90) => ({ text, confidence, bbox: { x0: 15, x1: 340, y0: y, y1: y + 22 } });
  const rows = mergeReceiptPages([
    { from: 0, to: 1000, offset: 0, lines: [line('МОЛОКО 1Л 2 шт × 24,50 49,00 А', 956), line('ОГІРКИ ВАГ', 989, 82)] },
    { from: 1000, to: 2000, offset: 920, lines: [line('ОГІРКИ ВАГ', 70, 94), line('0,500 кг × 28,00 14,00 А', 101),
      line('МОЛОКО 1Л 2 шт × 24,50 49,00 А', 131), line('МОЛОКО 1Л 2 шт × 24,50 49,00 А', 162)] },
  ]);
  assert.equal(rows.length, 5);
  assert.equal(rows[1].confidence, 94);
  assert.deepEqual(parseReceiptText(rows).lines.map(({ quantity, total }) => [quantity, total]), [[2, 49], [0.5, 14], [2, 49], [2, 49]]);
});

test('thermal OCR repairs only known receipt positions and checks arithmetic to cents', () => {
  const receipt = parseReceiptText('СІЛЬПО\nСМЕТАНА 15% 350\nr\nЗ wr x 41,90 125,70 А\nКАРТОПЛЯ МИТА ВАГ\n1,284 кг × 27,80 35,79 А\nСУМА 1 123,45');
  assert.equal(receipt.total, 1123.45);
  assert.deepEqual(receiptStock(receipt.lines[0]), { quantity: 1050, unit: 'g' });
  assert.equal(receipt.lines[1].quantity, 1.284);
  assert.equal(preselectReceiptLine(receipt.lines[1]), false);
  assert.ok(receipt.lines[1].uncertain.includes('total'));
  const [eggs] = parseReceiptText('ЯЙЦЯ C1 16WT 2 × 30,00 60,00 А').lines;
  assert.equal(eggs.packageAmount, null, 'do not turn an OCR-damaged pack size into 16 eggs');
  assert.equal(preselectReceiptLine(eggs), false);
});

test('OCR variation of a sale suffix does not resurrect a returned purchase', () => {
  const receipt = parseReceiptText('АТБ\nПОМІДОРИ ВАІ\n0,385 кг × 89,00 34,27 А\nCTOPHO ПОМІДОРИ ВАГ\n-0,385 кг × 89,00 -34,27 А\nСУМА 0,00');
  assert.deepEqual(receipt.lines, []);
  assert.equal(receipt.linesTotal, 0);
  assert.deepEqual(receipt.warnings, ['adjusted-items', 'no-lines']);
});

test('a decimal pack size on a wrapped product name is not treated as its price', () => {
  const receipt = parseReceiptText('СІЛЬПО\nОЛІЯ СОНЯШН. 0,85\nЛ\n2 шт × 75,50 151,00 А\nСУМА 151,00');
  assert.equal(receipt.lines.length, 1);
  assert.equal(receipt.lines[0].total, 151);
  assert.deepEqual(receiptStock(receipt.lines[0]), l(1.7));
  assert.deepEqual(receipt.warnings, []);
});
