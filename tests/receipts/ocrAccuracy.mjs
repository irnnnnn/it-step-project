// Real OCR check (not a parser test): renders the synthetic receipts in tests/fixtures/receipts as images
// in a browser, runs the app's local Tesseract.js OCR on them and compares the result with the source text.
// Usage: node --import tsx tests/receipts/ocrAccuracy.mjs [baseUrl]  (default http://127.0.0.1:3000, dev server or built app)
// Writes a JSON summary to stdout. Character accuracy = 1 - Levenshtein / length, on whitespace-collapsed lines.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { parseReceiptText } from '../../src/lib/receipts/parse.ts';
import { matchReceiptName, receiptStock } from '../../src/lib/receipts/match.ts';

// End to end: the purchases found in the OCR text compared with those found in the source text.
function purchases(text) {
  const receipt = parseReceiptText(text);
  return {
    receipt,
    items: receipt.lines.map((line) => {
      const match = matchReceiptName(line.name);
      return { product: match.ingredientId ?? match.kind, stock: JSON.stringify(receiptStock(line)), total: line.total };
    }),
  };
}
function compareItems(expected, actual) {
  const left = [...actual.items];
  let product = 0, complete = 0;
  for (const item of expected.items) {
    const index = left.findIndex((other) => other.product === item.product);
    if (index < 0) continue;
    product++;
    if (left[index].stock === item.stock && left[index].total === item.total) complete++;
    left.splice(index, 1);
  }
  return {
    expectedItems: expected.items.length, foundItems: actual.items.length, sameProduct: product, sameProductAmountAndPrice: complete,
    extraItems: left.length, storeOk: expected.receipt.store?.id === actual.receipt.store?.id,
    dateOk: expected.receipt.purchasedOn === actual.receipt.purchasedOn, totalOk: expected.receipt.total === actual.receipt.total,
  };
}

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:3000';
const dir = path.resolve('tests/fixtures/receipts');
const fixtures = readdirSync(dir).filter((name) => name.endsWith('.txt') && name !== 'ocr-noisy.txt').sort();
// Conditions: clean scan, phone-like (slight blur, skew, uneven light, JPEG), and a sideways photo the user rotates back.
const conditions = (process.env.OCR_CONDITIONS ?? 'clean,phone,rotated').split(',');

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
const page = await browser.newPage();
const external = [];
page.on('request', (request) => { if (!request.url().startsWith(baseUrl) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) external.push(request.url()); });
// A page without the app: same origin for the OCR assets, no app scripts or Vite reloads in between.
await page.goto(`${baseUrl}/ocr/v7/tesseract.js.LICENSE.md`);
for (let attempt = 0; ; attempt++) {
  // The Vite dev server optimises tesseract.js on first use; retry until the module loads.
  const ok = await page.evaluate(() => import('/src/lib/receipts/ocr.ts').then(() => true, () => false));
  if (ok) break;
  if (attempt > 5) throw new Error('OCR module did not load');
  await page.waitForTimeout(2000);
}

const results = [];
for (const name of fixtures) {
  const text = readFileSync(path.join(dir, name), 'utf8');
  for (const condition of conditions) {
    const outcome = await page.evaluate(async ({ text, condition }) => {
      const lines = text.split('\n');
      const font = 26, lineHeight = 36, padding = 40;
      const probe = document.createElement('canvas').getContext('2d');
      probe.font = `${font}px "DejaVu Sans Mono", monospace`;
      const width = Math.ceil(Math.max(...lines.map((line) => probe.measureText(line).width))) + padding * 2;
      const height = lines.length * lineHeight + padding * 2;
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#222'; ctx.font = probe.font; ctx.textBaseline = 'top';
      lines.forEach((line, index) => ctx.fillText(line, padding, padding + index * lineHeight));
      let image = canvas;
      if (condition === 'phone' || condition === 'rotated') {
        const photo = document.createElement('canvas');
        const turned = condition === 'rotated';
        photo.width = turned ? height + 80 : width + 80; photo.height = turned ? width + 80 : height + 80;
        const p = photo.getContext('2d');
        const gradient = p.createLinearGradient(0, 0, photo.width, photo.height);
        gradient.addColorStop(0, '#d8d4cc'); gradient.addColorStop(1, '#9d9890');
        p.fillStyle = gradient; p.fillRect(0, 0, photo.width, photo.height);
        p.translate(photo.width / 2, photo.height / 2);
        p.rotate((turned ? 90 : 0) * Math.PI / 180 + 0.012);
        p.filter = 'blur(0.7px) brightness(0.93)';
        p.drawImage(canvas, -width / 2, -height / 2);
        image = photo;
      }
      const blob = await new Promise((resolve) => image.toBlob(resolve, condition === 'clean' ? 'image/png' : 'image/jpeg', 0.82));
      const { recognizeReceiptImage } = await import('/src/lib/receipts/ocr.ts');
      const result = await recognizeReceiptImage(blob, { rotation: condition === 'rotated' ? 270 : 0 });
      return { text: result.text, confidence: result.confidence, durationMs: result.durationMs, bytes: blob.size };
    }, { text, condition });

    const norm = (value) => value.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    const expected = norm(text), actual = norm(outcome.text);
    const distance = levenshtein(expected, actual);
    const expectedLines = expected.split('\n');
    const actualLines = new Set(actual.split('\n'));
    results.push({
      fixture: name, condition, confidence: outcome.confidence, durationMs: outcome.durationMs, imageBytes: outcome.bytes,
      charAccuracy: Number((1 - distance / expected.length).toFixed(4)),
      exactLines: Number((expectedLines.filter((line) => actualLines.has(line)).length / expectedLines.length).toFixed(4)),
      endToEnd: compareItems(purchases(text), purchases(outcome.text)),
      text: actual,
    });
    process.stderr.write(`${name} ${condition}: ${results.at(-1).charAccuracy} (${outcome.durationMs} ms)\n`);
  }
}
await browser.close();
console.log(JSON.stringify({ baseUrl, externalRequests: external, results }, null, 2));
if (external.length) process.exitCode = 1;

function levenshtein(a, b) {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[b.length];
}
