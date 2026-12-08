import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({
  build: { outDir: process.env.SMAKOTA_BENCHMARK_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
function median(values) {
  return Math.round([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]);
}
try {
  for (const [path, selector] of [['/', 'main img[loading=eager]'], ['/recipes', 'main article img']]) {
    const runs = [];
    for (let iteration = 0; iteration < 3; iteration++) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      });
      try {
        await context.route('**/*', (route) => route.request().url().startsWith(origin)
          ? route.continue() : route.fulfill({ contentType: 'text/css', body: '' }));
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750,
        });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
        const image = page.locator(selector).first();
        await image.evaluate(async (img) => img.decode(), undefined, { timeout: 30000 });
        const data = await image.evaluate((img) => {
          const resources = performance.getEntriesByType('resource');
          const code = resources.filter(({ name }) => new URL(name).pathname.endsWith('.js'));
          return {
            firstImageMs: performance.now(),
            firstImageBytes: resources.find(({ name }) => name === img.currentSrc)?.encodedBodySize ?? 0,
            loadedJsBytes: code.reduce((sum, request) => sum + request.encodedBodySize, 0),
          };
        });
        runs.push(data);
      } finally {
        await context.close();
      }
    }
    console.log(path, JSON.stringify(Object.fromEntries(Object.keys(runs[0]).map((key) =>
      [key, median(runs.map((run) => run[key]))]))));
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
