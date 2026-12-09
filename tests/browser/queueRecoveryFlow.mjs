import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { openAccountCloud } from './accountNavigation.mjs';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';

const row = (quantity) => ({ collection: 'pantry', id: 'potato', data: {
  present: true, quantity, unit: 'g', lastOperationId: '0'.repeat(64),
} });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const cartKey = 'smakota-cart';
const goalsKey = 'smakota-account-goals';
const week = '2026-12-07';
const snapshot = (data) => JSON.stringify({ version: 1, data });
const goals = (kcal) => snapshot({ goal: null, kcal, proteinG: null, fatG: null, carbsG: null });
const cacheKeyFor = (uid, name = 'cloud-sync:v1') => 'smakota-account:' + JSON.stringify([uid, name]);

export async function checkQueueRecovery(browser, origin, auth, password) {
  assert.equal(process.env.GCLOUD_PROJECT, 'demo-smakota');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8088');
  const env = await initializeTestEnvironment({ projectId: 'demo-smakota', firestore: { host: '127.0.0.1', port: 8088 } });
  const context = await browser.newContext();
  const email = 'queue-recovery@example.test';
  try {
    const { user: { uid } } = await createUserWithEmailAndPassword(auth, email, password);
    const repo = createUserRepository(env.authenticatedContext(uid).firestore(), { currentUser: { uid } });
    const writeStock = (before, after, operationId) =>
      repo.applySync([{ before, after }], { kind: 'adjust', operationId });
    await writeStock(null, row(500), 'first-stock');
    const { id: receiptId } = await repo.commitInventory({ kind: 'adjust', sourceId: 'legacy-queue:0:0',
      changes: [{ ingredientId: 'potato', expectedRevision: 1, stock: { quantity: 300, unit: 'g' } }] });
    await writeStock(row(300), row(650), 'newer-stock');
    const stock = await repo.get('pantry', 'potato');
    const receipt = await repo.get('inventoryOperations', receiptId);

    await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    await page.goto(origin + '/account');
    await page.getByLabel('Електронна пошта', { exact: true }).fill(email);
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await button(page, 'Увійти').click();
    const saved = page.getByText('Усі зміни збережено', { exact: true });
    await openAccountCloud(page);
    await expect(saved).toBeVisible({ timeout: 20000 });
    const cacheKey = cacheKeyFor(uid);
    const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), cacheKey);

    await context.setOffline(true);
    await expect(page.getByText('Очікуємо підключення до інтернету', { exact: true })).toBeVisible();
    await page.evaluate(({ cacheKey, cartKey, goalsKey, newGoals, week }) => {
      const cache = JSON.parse(localStorage.getItem(cacheKey));
      const before = JSON.parse(cache.snapshots[cartKey]);
      before.data.pantryStock.potato.quantity = 500;
      const after = structuredClone(before);
      after.data.pantryStock.potato.quantity = 300;
      cache.operations = [
        { id: 'legacy-queue', key: cartKey, week, before: { [cartKey]: JSON.stringify(before) },
          after: { [cartKey]: JSON.stringify(after) }, claimed: true },
        { id: 'independent-goal', key: goalsKey, week, before: {}, after: { [goalsKey]: newGoals } },
      ];
      cache.failure = { operationId: 'legacy-queue', status: 'error' };
      localStorage.setItem(cacheKey, JSON.stringify(cache));
    }, { cacheKey, cartKey, goalsKey, newGoals: goals(2100), week });
    assert.equal(await repo.get('nutritionGoals', 'main'), null);
    await context.setOffline(false);
    await page.reload();
    await openAccountCloud(page);
    await expect(saved).toBeVisible({ timeout: 20000 });
    assert.deepEqual((await state()).operations, []);
    assert.deepEqual(await repo.get('pantry', 'potato'), stock);
    assert.deepEqual(await repo.get('inventoryOperations', receiptId), receipt);
    assert.equal((await repo.get('nutritionGoals', 'main')).data.kcal, 2100);

    // Reuse the ID with an unverified, newer draft. Its receipt must not be accepted.
    await page.evaluate(({ cacheKey, cartKey, goalsKey, newGoals, week }) => {
      const cache = JSON.parse(localStorage.getItem(cacheKey));
      const before = cache.snapshots[cartKey];
      const after = JSON.parse(before);
      after.data.pantryStock.potato.quantity = 200;
      const later = JSON.parse(before);
      later.data.pantryStock.potato.quantity = 420;
      cache.operations = [
        { id: 'legacy-queue', key: cartKey, week, before: { [cartKey]: before }, after: { [cartKey]: JSON.stringify(after) },
          claimed: true, stagedAt: new Date().toISOString() },
        { id: 'same-scope', key: cartKey, week, before: { [cartKey]: before }, after: { [cartKey]: JSON.stringify(later) } },
        { id: 'second-goal', key: goalsKey, week, before: { [goalsKey]: cache.snapshots[goalsKey] }, after: { [goalsKey]: newGoals } },
      ];
      localStorage.setItem(cacheKey, JSON.stringify(cache));
    }, { cacheKey, cartKey, goalsKey, newGoals: goals(2200), week });
    await page.reload();
    await expect(page.getByRole('alert').getByText('Не вдалося зберегти зміни.', { exact: false })).toBeVisible({ timeout: 20000 });
    await button(page, 'Відкрити стан збереження').click();
    const retry = button(page, 'Повторно перевірити квитанцію');
    await expect(retry).toBeVisible({ timeout: 20000 });
    await expect.poll(async () => (await repo.get('nutritionGoals', 'main')).data.kcal).toBe(2200);
    await expect.poll(async () => (await state()).operations.map(({ id }) => id)).toEqual(['legacy-queue', 'same-scope']);
    await retry.click();
    await expect(retry).toBeVisible();
    assert.deepEqual(await repo.get('pantry', 'potato'), stock);
    assert.deepEqual(await repo.get('inventoryOperations', receiptId), receipt);

    // Firestore success followed by a browser storage failure must remain distinguishable.
    await page.evaluate((cartKey) => localStorage.setItem(cartKey, JSON.stringify({
      version: 5, data: { pantryStock: { carrot: { quantity: 100, unit: 'g' } } },
    })), cartKey);
    await page.reload();
    await page.evaluate((marker) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, data) {
        if (key === marker) throw new DOMException('Synthetic quota', 'QuotaExceededError');
        return write.call(this, key, data);
      };
      window.restoreGuestStorage = () => { Storage.prototype.setItem = write; };
    }, cacheKeyFor(uid, 'guest-import-dismissed'));
    await button(page, 'Переглянути гостьові дані').click();
    await button(page, 'Перенести дані до акаунту').click();
    await expect(page.getByText('Дані перенесено до акаунта. Браузер не зберіг рішення про перенесення.')).toBeVisible();
    const imported = await repo.get('pantry', 'carrot');
    assert.equal(imported.data.quantity, 100);
    await page.evaluate(() => window.restoreGuestStorage());
    await button(page, 'Зберегти рішення на цьому пристрої').click();
    await expect(page.getByText('Дані перенесено.', { exact: true })).toBeVisible();
    assert.deepEqual(await repo.get('pantry', 'carrot'), imported);
    await page.reload();
    await expect(button(page, 'Продовжити без перенесення')).toHaveCount(0);
    assert.ok(await page.evaluate((key) => localStorage.getItem(key), cartKey));
    assert.deepEqual((await state()).operations.map(({ id }) => id), ['legacy-queue', 'same-scope']);
    console.log('Queue recovery passed: offline legacy receipt, uncertain receipt retained, independent goals synced, and guest decision retried locally.');
  } finally {
    await context.close();
    await env.cleanup();
  }
}
