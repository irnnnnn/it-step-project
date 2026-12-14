import assert from 'node:assert/strict';
import { chromium, devices, expect, webkit } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const engines = [chromium, ...(process.env.SMAKOTA_TEST_WEBKIT === '1' ? [webkit] : [])];

try {
  for (const engine of engines) {
    const mobile = engine === webkit;
    const t = (uk, en) => mobile ? en : uk;
    const browser = await engine.launch(mobile ? {} : { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
    try {
      const context = await browser.newContext({
        ...(mobile ? { ...devices['iPhone 13'], viewport: { width: 320, height: 744 } } : { viewport: { width: 1440, height: 900 } }),
        reducedMotion: 'no-preference',
        storageState: { cookies: [], origins: [{ origin, localStorage: [
          { name: 'smakota-lang', value: t('uk', 'en') },
          { name: 'smakota-planner', value: JSON.stringify({ version: 4, data: {
            activeStep: 'kitchen', hasSelectedAppliances: true, selectedAppliances: ['grill', 'airfryer'],
          } }) },
        ] }] },
      });
      await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
      const page = await context.newPage();
      await page.goto(origin + '/cook');
      const kitchen = page.getByRole('heading', { name: t('Що є на кухні?', 'What’s in your kitchen?') });
      await expect(kitchen).toBeVisible();
      const panel = kitchen.locator('xpath=ancestor::div[contains(@class,"space-y-10")][1]/parent::div');
      await expect(panel).toHaveCSS('transform', 'none');
      await expect(page.getByRole('button', { name: /Гриль на вугіллі|Charcoal grill/i })).toHaveCount(0);
      await expect(page.getByText(/Деякі поля збережених даних потребують відновлення|Some saved data needs recovery/i)).toHaveCount(0);
      await expect(page.getByRole('button', { name: t(/Аерогриль/, /Air Fryer/) })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByText(t('Обрано техніки: 1 із 7', 'Selected appliances: 1 of 7'))).toBeVisible();

      const waffle = page.getByRole('button', { name: t(/Вафельниця/, /Waffle Iron/) });
      await waffle.scrollIntoViewIfNeeded();
      const photo = waffle.getByRole('img');
      await expect(photo).toHaveAttribute('src', '/src/assets/images/appliance-waffle-iron.webp');
      await expect.poll(() => photo.evaluate((element) => element.naturalWidth)).toBe(1024);
      const frame = await waffle.evaluate((card) => {
        const positions = [];
        const record = () => {
          const { x, y, width, height } = card.getBoundingClientRect();
          positions.push([x + window.scrollX, y + window.scrollY, width, height]);
        };
        let id;
        const sample = () => { record(); id = requestAnimationFrame(sample); };
        sample();
        window.stopEquipmentSample = () => { cancelAnimationFrame(id); record(); return positions; };
        return positions[0];
      });
      await waffle.click();
      await expect(waffle).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByText(t('Обрано техніки: 2 із 7', 'Selected appliances: 2 of 7'))).toBeVisible();
      const positions = await page.evaluate(() => window.stopEquipmentSample());
      assert.ok(positions.length > 1);
      assert.ok(positions.every((position) => position.every((value, index) => Math.abs(value - frame[index]) < 1)), JSON.stringify(positions));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.reload();
      await expect(waffle).toHaveAttribute('aria-pressed', 'true');
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('smakota-planner')).data.selectedAppliances), ['airfryer', 'waffle_iron']);

      await page.goto(origin + '/recipes');
      await page.getByText(t('Додаткові фільтри', 'More filters'), { exact: true }).click();
      const equipment = page.getByRole('combobox', { name: t('Необхідна техніка', 'Required appliance') });
      await expect(equipment.locator('option[value="grill"]')).toHaveCount(0);
      await expect(equipment.locator('option[value="airfryer"]')).toHaveCount(1);
      await equipment.selectOption('waffle_iron');
      await expect(page.getByRole('article')).toHaveCount(10);
      await expect(page.getByRole('heading', { name: t('Класичні брюссельські вафлі', 'Classic Brussels Waffles'), exact: true })).toBeVisible();
    } finally { await browser.close(); }
    console.log(`${engine.name()}: appliance photos, legacy settings, stable card geometry and waffle catalog filter passed.`);
  }
} finally { await new Promise((resolve) => server.httpServer.close(resolve)); }
