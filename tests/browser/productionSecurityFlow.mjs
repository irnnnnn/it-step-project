import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { chromium, expect, webkit } from 'playwright/test';
import { build } from 'vite';
import { createAssistantApp } from '../../server/assistant.ts';

const serverCanary = 'smakota-build-check-server-only';
const privateCanary = 'smakota-build-check-unlisted-firebase';
const publicDomain = 'ci-public-web-config.example.test';
const emulator = process.env.SMAKOTA_SECURITY_EMULATORS === '1';
const demoCredentials = { email: `csp-browser-${randomUUID()}@example.test`, password: 'Demo-local-only-123!' };
const webConfig = emulator ? {
  VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35),
  VITE_FIREBASE_PROJECT_ID: 'demo-smakota', VITE_FIREBASE_APP_ID: '1:123:web:abc', VITE_FIREBASE_USE_EMULATORS: 'true',
} : {};
const out = await mkdtemp(join(tmpdir(), 'smakota-production-policy-'));
let server;
try {
  Object.assign(process.env, {
    GEMINI_API_KEY: serverCanary, VITE_FIREBASE_PRIVATE_CANARY: privateCanary,
    VITE_FIREBASE_AUTH_DOMAIN: publicDomain, ...webConfig,
  });
  if (emulator) {
    assert.equal(process.env.GCLOUD_PROJECT, 'demo-smakota');
    assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
    assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8088');
    const { initializeApp, deleteApp } = await import('firebase/app');
    const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = await import('firebase/auth');
    const app = initializeApp({ apiKey: webConfig.VITE_FIREBASE_API_KEY, projectId: 'demo-smakota' }, 'csp-fixtures');
    try {
      const auth = getAuth(app);
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      await createUserWithEmailAndPassword(auth, demoCredentials.email, demoCredentials.password);
    } finally { await deleteApp(app); }
  }
  await build({ logLevel: 'error', build: { outDir: out } });
  const html = await readFile(join(out, 'index.html'), 'utf8');
  const files = (await readdir(join(out, 'assets'))).filter((file) => /\.(?:m?js|css|map)$/.test(file));
  const assets = await Promise.all(files.map((file) => readFile(join(out, 'assets', file), 'utf8')));
  assert.ok(assets.some((asset) => asset.includes(publicDomain)), 'approved Firebase setting is still public');
  assert.ok([html, ...assets].every((asset) => !asset.includes(serverCanary) && !asset.includes(privateCanary)),
    'server and unlisted Firebase variables stay out of the client bundle');

  const { app, close } = createAssistantApp({
    NODE_ENV: 'production', ASSISTANT_ENABLED: '0', ASSISTANT_RUN_DIAGNOSTICS: '0',
    VITE_FIREBASE_AUTH_DOMAIN: publicDomain, ...webConfig,
  });
  app.use(express.static(out));
  app.get('*', (_req, res) => res.sendFile(join(out, 'index.html')));
  server = app.listen(0, '127.0.0.1');
  server.once('close', close);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, 'inline theme bootstrap exists');
  const hash = createHash('sha256').update(script).digest('base64');
  for (const route of ['/', '/recipes', '/account', '/assets/' + files[0]]) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'self'/);
    const policy = response.headers.get('content-security-policy');
    assert.ok(policy.includes(`'sha256-${hash}'`) && policy.includes('https://' + publicDomain));
    assert.ok(!policy.match(/script-src[^;]*'unsafe-inline'/));
    assert.equal(policy.includes('http://127.0.0.1:9099'), emulator);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  }
  const api = await fetch(origin + '/api/assistant', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://different.example.test' }, body: '{}',
  });
  assert.equal(api.status, 503);
  assert.equal(api.headers.get('cache-control'), 'no-store');
  assert.equal(api.headers.get('access-control-allow-origin'), null);
  // The body adds only the request id, which matches X-Request-Id; nothing about the server configuration leaks.
  const requestId = api.headers.get('x-request-id');
  assert.match(requestId ?? '', /^[0-9a-f]{12}$/);
  assert.deepEqual(await api.json(), { error: 'disabled', requestId });

  for (const engine of process.env.SMAKOTA_TEST_WEBKIT === '1' ? [chromium, webkit] : [chromium]) {
    const browser = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    try {
      const page = await browser.newPage();
      const violations = [];
      await page.exposeFunction('recordCspViolation', (directive) => violations.push(directive));
      await page.addInitScript(() => {
        localStorage.setItem('smakota-theme', 'dark');
        localStorage.setItem('smakota-lang', 'en');
        addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
          let source = blockedURI;
          try { const url = new URL(blockedURI); source = url.origin === 'null' ? url.protocol : url.origin; } catch { /* directive keyword */ }
          window.recordCspViolation(`${violatedDirective} ${source}`);
        });
      });
      await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
      await page.goto(origin + '/recipes');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);
      await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toBeVisible();
      if (emulator) {
        await page.goto(origin + '/account');
        await page.getByLabel('Email', { exact: true }).fill(demoCredentials.email);
        await page.getByLabel('Password', { exact: true }).fill(demoCredentials.password);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'My profile' })).toBeVisible({ timeout: 15000 });
      }
      assert.deepEqual(violations, []);
      console.log(`${engine.name()}: production headers, CSP and theme bootstrap passed.`);
    } finally {
      await browser.close();
    }
  }
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  await rm(out, { recursive: true, force: true });
}
