import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices, expect, webkit } from 'playwright/test';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const engines = [chromium, ...(process.env.SMAKOTA_TEST_WEBKIT === '1' ? [webkit] : [])];
const sizes = [320, 375, 390, 430, 768, 1024, 1440];
const names = {
  uk: ['Мікрохвильовка', 'Блендер', 'Вафельниця', 'Аерогриль', 'Плита', 'Мультиварка', 'Духовка'],
  en: ['Microwave', 'Blender', 'Waffle Iron', 'Air Fryer', 'Stovetop', 'Multicooker', 'Oven'],
};
const screenshotDir = process.env.SMAKOTA_KITCHEN_SCREENSHOTS;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

try {
  for (const engine of engines) {
    const mobile = engine === webkit;
    const language = mobile ? 'en' : 'uk';
    const theme = mobile ? 'dark' : 'light';
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 1080 };
    const t = (uk, en) => mobile ? en : uk;
    const browser = await engine.launch(mobile ? {} : { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
    try {
      const context = await browser.newContext({
        ...(mobile ? devices['iPhone 13'] : {}),
        viewport, colorScheme: theme, reducedMotion: mobile ? 'reduce' : 'no-preference',
        storageState: { cookies: [], origins: [{ origin, localStorage: [
          { name: 'smakota-lang', value: language },
          { name: 'smakota-theme', value: theme },
          { name: 'smakota-planner', value: JSON.stringify({ version: 4, data: {
            activeStep: 'kitchen', hasSelectedAppliances: true, selectedAppliances: ['grill', 'airfryer'],
          } }) },
        ] }] },
      });
      await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
      const page = await context.newPage();
      await page.goto(origin + '/cook');
      const kitchen = page.getByRole('region', { name: t('Що є на кухні?', 'What’s in your kitchen?') });
      const scene = kitchen.getByRole('group', { name: t('Кухонна техніка', 'Kitchen appliances') });
      const options = scene.getByRole('button');
      const button = (name) => kitchen.getByRole('button', { name, exact: true });
      const choose = (target) => mobile ? target.tap() : target.click();
      const waffle = options.nth(2);
      const fryer = options.nth(3);
      const count = (number) => kitchen.getByRole('status').getByText(t(`Обрано техніки: ${number} із 7`, `Selected appliances: ${number} of 7`));
      const selected = () => page.evaluate(() => JSON.parse(localStorage.getItem('smakota-planner')).data.selectedAppliances);

      await expect(scene).toBeVisible();
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b).*/);
      await expect(scene.locator('.kitchen-art')).toHaveCount(1);
      await expect(scene.locator('img, canvas')).toHaveCount(0);
      await expect(options).toHaveCount(7);
      await expect(scene.getByRole('button', { name: /Гриль на вугіллі|Charcoal grill/i })).toHaveCount(0);
      await expect(page.getByText(/Деякі поля збережених даних потребують відновлення|Some saved data needs recovery/i)).toHaveCount(0);
      await expect(fryer).toHaveAttribute('aria-pressed', 'true');
      await expect(count(1)).toBeVisible();
      for (const name of names[language]) await expect(button(name)).toHaveCount(1);
      const durations = await scene.locator('.kitchen-shell').first().evaluate((shell) =>
        getComputedStyle(shell).transitionDuration.split(',').map((value) => Number.parseFloat(value)));
      assert.ok(durations.every((duration) => mobile ? duration < .001 : duration === .18));

      for (const width of sizes) {
        await page.setViewportSize({ width, height: viewport.height });
        const layout = await scene.evaluate((element) => {
          const rect = (node) => {
            const { top, right, bottom, left, width, height } = node.getBoundingClientRect();
            return { top, right, bottom, left, width, height };
          };
          return { scene: rect(element), hit: [...element.querySelectorAll('button')].map(rect),
            overflow: document.documentElement.scrollWidth > innerWidth };
        });
        assert.equal(layout.overflow, false, `${engine.name()} at ${width}px`);
        assert.ok(layout.scene.width <= 800.5 && layout.scene.left >= 0 && layout.scene.right <= width + .5);
        for (const [index, rect] of layout.hit.entries()) {
          assert.ok(rect.width >= 44 && rect.height >= 44, JSON.stringify({ width, index, rect }));
          assert.ok(rect.left >= layout.scene.left && rect.right <= layout.scene.right && rect.top >= layout.scene.top && rect.bottom <= layout.scene.bottom);
          assert.ok(layout.hit.slice(index + 1).every((next) =>
            rect.right <= next.left || rect.left >= next.right || rect.bottom <= next.top || rect.top >= next.bottom), `overlapping hit areas at ${width}px`);
        }
      }
      await page.setViewportSize(viewport);

      // Track the same SVG, button, scroll position and navigation through a tap.
      await scene.scrollIntoViewIfNeeded();
      await expect(kitchen.locator('..')).toHaveCSS('transform', 'none');
      await scene.evaluate((element) => {
        const nav = element.closest('section').querySelector(':scope > div:last-child > button:last-child');
        const art = element.querySelector('svg');
        const original = element.querySelectorAll('button')[2];
        const frames = [];
        const sample = () => {
          const bounds = original.getBoundingClientRect();
          frames.push({ geometry: [bounds.x, bounds.y, bounds.width, bounds.height, window.scrollY, nav.getBoundingClientRect().y],
            connected: element.isConnected && art.isConnected && original.isConnected });
        };
        let frame;
        const tick = () => { sample(); frame = requestAnimationFrame(tick); };
        tick();
        window.finishKitchenSample = () => { cancelAnimationFrame(frame); sample(); return frames; };
      });
      await choose(waffle);
      await expect(waffle).toHaveAttribute('aria-pressed', 'true');
      await expect(count(2)).toBeVisible();
      const frames = await page.evaluate(() => window.finishKitchenSample());
      assert.ok(frames.length > 1);
      assert.ok(frames.every(({ connected, geometry }) => connected &&
        geometry.every((value, index) => Math.abs(value - frames[0].geometry[index]) < 1)), JSON.stringify(frames));
      if (mobile) await expect(waffle.locator('.kitchen-label')).toHaveCSS('opacity', '1');

      await page.reload();
      await expect(waffle).toHaveAttribute('aria-pressed', 'true');
      assert.deepEqual(await selected(), ['airfryer', 'waffle_iron']);

      await button(t('Обрати все', 'Select all')).click();
      await expect(scene.locator('button[aria-pressed="true"]')).toHaveCount(7);
      await expect(count(7)).toBeVisible();
      await expect(kitchen.getByRole('status')).toContainText(names[language][6]);
      await button(t('Очистити', 'Clear')).click();
      await expect(scene.locator('button[aria-pressed="false"]')).toHaveCount(7);
      await expect(count(0)).toBeVisible();

      if (!mobile) {
        await button('Очистити').focus();
        await page.keyboard.press('Tab');
        await expect(options.first()).toBeFocused();
        await expect(options.first().locator('.kitchen-label')).toHaveCSS('opacity', '1');
        await page.keyboard.press('Space');
        await expect(options.first()).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('Enter');
        await expect(options.first()).toHaveAttribute('aria-pressed', 'false');
      }
      for (const option of await options.all()) {
        await choose(option);
        await expect(option).toHaveAttribute('aria-pressed', 'true');
        await choose(option);
        await expect(option).toHaveAttribute('aria-pressed', 'false');
      }

      if (screenshotDir) {
        for (const index of mobile ? [0, 2, 6] : [1, 3, 4, 6]) await choose(options.nth(index));
        await kitchen.screenshot({ path: join(screenshotDir, mobile ? 'mobile-dark-en.png' : 'desktop-light-uk.png'), animations: 'disabled' });
        await button(t('Очистити', 'Clear')).click();
      }

      await choose(fryer);
      await button(t('Далі: Стиль харчування', 'Next: Eating style')).click();
      await expect(page.getByRole('heading', { name: t('Оберіть стиль харчування', 'Choose your eating style') })).toBeVisible();
      await page.getByRole('button', { name: t('Назад', 'Back'), exact: true }).click();
      await expect(fryer).toHaveAttribute('aria-pressed', 'true');
      await expect(waffle).toHaveAttribute('aria-pressed', 'false');

      const waffleHeading = t('Класичні брюссельські вафлі', 'Classic Brussels Waffles');
      async function filterWaffleRecipes() {
        await page.goto(origin + '/recipes');
        await page.getByText(t('Додаткові фільтри', 'More filters'), { exact: true }).click();
        const equipment = page.getByRole('combobox', { name: t('Необхідна техніка', 'Required appliance') });
        await expect(equipment.locator('option[value="grill"]')).toHaveCount(0);
        await equipment.selectOption('waffle_iron');
        await expect(page.getByRole('article')).toHaveCount(10);
        await page.getByRole('checkbox', { name: t(/Враховувати харчування/, /Apply planner diet/) }).check();
      }
      await filterWaffleRecipes();
      await expect(page.getByRole('article')).toHaveCount(0);
      await page.goto(origin + '/cook');
      await choose(waffle);
      await expect(waffle).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(selected).toEqual(['airfryer', 'waffle_iron']);
      await filterWaffleRecipes();
      await expect(page.getByRole('article')).toHaveCount(10);
      await expect(page.getByRole('heading', { name: waffleHeading, exact: true })).toBeVisible();
    } finally { await browser.close(); }
    console.log(`${engine.name()}: kitchen illustration, seven viewport sizes, keyboard or touch, stable geometry, persistence, navigation and recipe compatibility passed.`);
  }
} finally { await new Promise((resolve) => server.httpServer.close(resolve)); }
