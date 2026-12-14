import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { chromium, expect, webkit } from 'playwright/test';
import { createAssistantApp } from '../../server/assistant.ts';
import { OCR_BASE, OCR_WORKER_PATH } from '../../src/lib/receipts/assetPaths.ts';
import { receiptPhotoSample, renderReceiptPhoto } from '../receipts/receiptPhotoSamples.mjs';
import { matchReceiptRows } from '../receipts/receiptPhotoScoring.mjs';

const text = readFileSync('tests/fixtures/receipts/adjustment-style.txt', 'utf8');
const dist = resolve(process.env.SMAKOTA_AUDIT_DIST ?? 'dist');
const { app, close } = createAssistantApp({
  NODE_ENV: 'production', ASSISTANT_ENABLED: '0', ASSISTANT_RUN_DIAGNOSTICS: '0',
});
const ocrRequests = [];
app.use((request, _response, next) => {
  if (request.path.startsWith(OCR_BASE)) ocrRequests.push([request.method, request.path]);
  next();
});
app.use(express.static(dist));
app.get('*', (_request, response) => response.sendFile(resolve(dist, 'index.html')));
const server = app.listen(0, '127.0.0.1');
server.once('close', close);
await new Promise((done, reject) => server.once('listening', done).once('error', reject));
const origin = 'http://127.0.0.1:' + server.address().port;

try {
  const pageResponse = await fetch(origin + '/pantry', { method: 'HEAD' });
  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get('content-security-policy'), /worker-src 'self'/);
  assert.doesNotMatch(pageResponse.headers.get('content-security-policy'), /(?:wasm-)?unsafe-eval/);
  const workerResponse = await fetch(origin + OCR_WORKER_PATH, { method: 'HEAD' });
  assert.equal(workerResponse.status, 200);
  assert.match(workerResponse.headers.get('content-type'), /javascript/);
  assert.equal(workerResponse.headers.get('content-security-policy'),
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'");

  const engines = process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium];
  for (const engine of engines) {
    ocrRequests.length = 0;
    const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const external = [];
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin === origin || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
        external.push(url.origin);
        return route.abort();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
      await page.addInitScript(() => localStorage.setItem('smakota-lang', 'uk'));
      await page.goto(origin + '/pantry');
      const jpeg = Buffer.from((await page.evaluate((receipt) => {
        const lines = receipt.trimEnd().split('\n');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const font = '32px "DejaVu Sans Mono", monospace';
        ctx.font = font;
        canvas.width = Math.max(900, Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + 80);
        canvas.height = lines.length * 48 + 80;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#222';
        ctx.font = font;
        ctx.textBaseline = 'top';
        lines.forEach((line, index) => ctx.fillText(line, 40, 40 + index * 48));
        return canvas.toDataURL('image/jpeg', 0.88);
      }, text)).split(',')[1], 'base64');

      const open = page.getByRole('button', { name: 'Сканувати чек' });
      const dialog = page.getByRole('dialog', { name: 'Сканувати чек' });
      const upload = async () => {
        await open.click();
        await dialog.getByTestId('receipt-file').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: jpeg });
        await expect(dialog.getByRole('img', { name: 'Попередній перегляд чека' })).toBeVisible();
        await dialog.getByRole('button', { name: 'Розпізнати чек' }).click();
        await expect(dialog.getByRole('list', { name: 'Розпізнані покупки' })).toBeVisible({ timeout: 60_000 });
      };
      const lots = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('smakota-cart') ?? '{}').data?.pantryLots ?? {}));
      await upload();
      const list = dialog.getByRole('list', { name: 'Розпізнані покупки' });
      await expect(list.getByRole('listitem')).toHaveCount(4);
      await expect(dialog.getByText(/Повернення, скасовані позиції/)).toBeVisible();
      await expect(list.getByRole('textbox', { name: /Назва · .*МОЛОКО/ })).toHaveCount(0);
      await expect(list.getByRole('combobox', { name: /Продукт у запасах · .*ФІЛЕ/ })).toHaveValue('chicken_fillet');
      await expect(list.getByRole('spinbutton', { name: /Кількість · .*КАРТОПЛЯ/ })).toHaveValue('0.5');
      const eggs = list.getByRole('spinbutton', { name: /Кількість · .*ЯЙЦЯ/ });
      // Thermal print can lose the package size in “10ШТ”. The user knows
      // there were two packs and corrects the number of eggs before import.
      assert.ok([2, 20].includes(Number(await eggs.inputValue())));
      await eggs.fill('20');
      assert.equal(Number(await list.getByRole('spinbutton', { name: /Сума, ₴ · .*СМЕТАНА/ }).inputValue()), 30);
      const cream = list.getByRole('spinbutton', { name: /Кількість · .*СМЕТАНА/ });
      await expect(cream).toHaveValue('');
      await cream.fill('350');
      await list.getByRole('combobox', { name: /Одиниця · .*СМЕТАНА/ }).selectOption('g');
      assert.equal((await lots()).length, 0, 'reading and review do not change the pantry');
      for (const [printedName, id] of [['КАРТОПЛЯ', 'potato'], ['ЯЙЦЯ', 'eggs'], ['СМЕТАНА', 'sour_cream']]) {
        await list.getByRole('combobox', { name: new RegExp(`Продукт у запасах · .*${printedName}`) }).selectOption(id);
      }
      const selected = list.getByRole('checkbox', { name: /Додати до запасів/ });
      for (const checkbox of await selected.all()) await checkbox.check();
      await dialog.getByRole('button', { name: 'Далі (4)' }).click();
      await dialog.getByRole('button', { name: 'Підтвердити й додати (4)' }).dblclick();
      await expect(dialog.getByText('Додано до запасів: 4 партій.')).toBeVisible();
      assert.deepEqual((await lots()).map(({ ingredientId, stock }) => [ingredientId, stock.quantity, stock.unit]).sort(), [
        ['chicken_fillet', 0.5, 'kg'], ['eggs', 20, 'pcs'], ['potato', 0.5, 'kg'], ['sour_cream', 350, 'g'],
      ]);
      assert.ok(ocrRequests.every(([method]) => method === 'GET'));
      for (const file of ['worker.min.js', 'ukr.traineddata.gz', 'eng.traineddata.gz']) {
        assert.ok(ocrRequests.some(([, filename]) => filename === OCR_BASE + file), file);
      }
      assert.ok(ocrRequests.some(([, filename]) => filename.endsWith('.wasm')), 'local WASM was fetched');
      assert.deepEqual(external, []);
      console.log(`${engine.name()}: production receipt JPEG recognized locally, corrections excluded, four lots saved once.`);

      await dialog.getByRole('button', { name: 'Готово' }).click();
      const sample = receiptPhotoSample('silpo');
      const photo = await page.evaluate(renderReceiptPhoto, { sample, condition: 'angled' });
      await open.click();
      await dialog.getByTestId('receipt-file').setInputFiles({ name: 'long-receipt.jpg', mimeType: 'image/jpeg',
        buffer: Buffer.from(photo.encoded.split(',')[1], 'base64') });
      await dialog.getByRole('button', { name: 'Розпізнати чек' }).click();
      await expect(list).toBeVisible({ timeout: 90_000 });
      const products = await list.getByRole('listitem').evaluateAll((rows) => rows.map((row) => ({
        name: row.querySelector('input[aria-label^="Назва ·"]')?.value ?? '',
        product: row.querySelector('select[aria-label^="Продукт у запасах ·"]')?.value ?? null,
        total: Number(row.querySelector('input[aria-label^="Сума, ₴ ·"]')?.value),
        auto: row.querySelector('input[aria-label^="Додати до запасів ·"]')?.checked === true,
      })));
      const aligned = matchReceiptRows(sample.gold, products);
      assert.ok(aligned.length >= Math.ceil(sample.gold.length * 0.9), `${aligned.length}/${sample.gold.length} long receipt items recognized`);
      const expectedByIndex = new Map(aligned.map(({ target, found }) => [found, sample.gold[target].product]));
      assert.ok(products.every((item, index) => !item.auto || item.product === expectedByIndex.get(index)), 'no incorrect products preselected');
      await expect(dialog.getByRole('button', { name: 'Спробувати розпізнавання за допомогою ШІ' })).toHaveCount(0);
      assert.equal((await lots()).length, 4, 'reviewing an additional image never creates pantry lots');
      assert.deepEqual(external, []);
      console.log(`${engine.name()}: ${aligned.length}/${sample.gold.length} items on the long angled JPEG, no erroneous preselection or network upload.`);
    } finally { await browser.close(); }
  }
} finally {
  await new Promise((done) => server.close(done));
}
