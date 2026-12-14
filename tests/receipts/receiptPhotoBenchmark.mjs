// Launch against a local Vite server. Images are generated from synthetic fixtures, then actually recognised.
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { evaluateReceiptPhoto } from './receiptPhotoScoring.mjs';
import { chromium } from 'playwright';
import { receiptPhotoSample, renderReceiptPhoto, RECEIPT_PHOTO_SHOPS, RECEIPT_PHOTO_CONDITIONS } from './receiptPhotoSamples.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:3000';
const shops = process.env.RECEIPT_PHOTO_SHOPS?.split(',') ?? RECEIPT_PHOTO_SHOPS;
const conditions = process.env.RECEIPT_PHOTO_CONDITIONS?.split(',') ?? RECEIPT_PHOTO_CONDITIONS;
const profile = process.env.OCR_PROFILE;
const server = await chromium.launchServer(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
const browser = await chromium.connect(server.wsEndpoint());
const page = await browser.newPage();
const requests = new Set();
page.on('request', (request) => {
  const address = request.url();
  if (!address.startsWith(origin + '/') && !/^(data|blob):/u.test(address)) requests.add(new URL(address).origin);
});

// Sample proportional resident memory of the whole isolated Chromium process tree on Linux.
// PSS apportions shared mappings so Chromium's processes do not count the same pages repeatedly.
function browserPss() {
  if (process.platform !== 'linux') return null;
  const tree = new Map();
  for (const pid of readdirSync('/proc').filter((entry) => /^\d+$/u.test(entry))) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const parent = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
      const children = tree.get(parent) ?? [];
      children.push(Number(pid));
      tree.set(parent, children);
    } catch { /* Process exited between listing and reading. */ }
  }
  const queue = [server.process().pid];
  let pss = 0;
  for (const pid of queue) {
    queue.push(...(tree.get(pid) ?? []));
    try { pss += Number(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+)/mu)?.[1] ?? 0); } catch { /* Unavailable or exited. */ }
  }
  return pss || null;
}

const results = [];
try {
  await page.goto(origin + '/ocr/v7/tesseract.js.LICENSE.md');
  // Vite may optimise an imported dependency on the first request.
  for (let attempts = 0; attempts < 4; attempts++) {
    const loaded = await page.evaluate(() => import('/src/lib/receipts/ocr.ts').then(() => true, () => false));
    if (loaded) break;
    await page.reload();
  }
  for (const shop of shops) for (const condition of conditions) {
    const sample = receiptPhotoSample(shop);
    const image = await page.evaluate(renderReceiptPhoto, { sample, condition });
    const bytes = Buffer.from(image.encoded.split(',')[1], 'base64');
    const before = browserPss();
    let peak = before;
    const sampler = setInterval(() => { peak = Math.max(peak ?? 0, browserPss() ?? 0); }, 150);
    let outcome;
    try {
      outcome = await page.evaluate(async ({ encoded, profile }) => {
        const [{ recognizeReceiptImage }, { parseReceiptText }, { receiptReviewMatch, matchReceiptName, receiptStock, preselectReceiptLine }] = await Promise.all([
          import('/src/lib/receipts/ocr.ts'), import('/src/lib/receipts/parse.ts'), import('/src/lib/receipts/match.ts'),
        ]);
        const image = await fetch(encoded).then((response) => response.blob());
        let result;
        try { result = await recognizeReceiptImage(image, { profile }); }
        catch (error) {
          if (error.reason !== 'empty') throw error;
          return { text: '', products: [], confidence: 0, durationMs: null, store: null, date: null, total: null };
        }
        const receipt = parseReceiptText(result.lines.length ? result.lines : result.text);
        const products = receipt.lines.flatMap((line) => {
          const match = receiptReviewMatch(line);
          if (match.kind === 'non-food') return [];
          return [{ name: line.name, amount: line.quantity, unit: line.quantityUnit, total: line.total,
            product: match.ingredientId, lexicalId: matchReceiptName(line.name).ingredientId,
            auto: preselectReceiptLine?.(line, match) ?? (match.ingredientId !== null && receiptStock(line) !== null &&
              !line.uncertain.includes('quantity') && !line.uncertain.includes('total')) }];
        });
        return { text: result.text, products, confidence: result.confidence, durationMs: result.durationMs,
          store: receipt.store?.id ?? null, date: receipt.purchasedOn, total: receipt.total };
      }, { encoded: image.encoded, profile });
    } finally { clearInterval(sampler); }
    const result = { shop, condition, width: image.width, height: image.height,
      sha256: createHash('sha256').update(bytes).digest('hex'), peakPssKiB: peak, startPssKiB: before,
      ...evaluateReceiptPhoto(sample, outcome, condition), ...outcome };
    results.push(result);
    process.stderr.write(`${shop}/${condition}: ${result.found}/${result.expected} items, ${result.correctIds} IDs, ${result.wrongSelected} wrong selected, ${result.durationMs} ms\n`);
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify({ profile: profile ?? 'document', requests: [...requests], results }, null, 2));
process.exitCode = requests.size ? 1 : 0;
