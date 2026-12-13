import type { RequestHandler } from 'express';
import { OCR_WORKER_PATH } from '../src/lib/receipts/assetPaths';

const defaultAuthDomain = 'smakota2026-9ab79.firebaseapp.com';
// SHA-256 of the inline language and theme bootstrap in index.html.
const themeBootstrap = "'sha256-pAPjLGuFL1ZP6H0iaM1N4LSOHz801mM2/4ho/OiG9Hs='";
const recaptcha = ['https://www.google.com/recaptcha/', 'https://www.recaptcha.net/recaptcha/'];

export function productionSecurityHeaders(env: NodeJS.ProcessEnv): RequestHandler {
  const domain = env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const authOrigin = 'https://' + (domain && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain) ? domain : defaultAuthDomain);
  const connections = ["'self'", 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com',
    'https://www.googleapis.com', 'https://firestore.googleapis.com', ...recaptcha];
  // The Firebase web client enables the demo emulators only on loopback.
  const demo = env.VITE_FIREBASE_PROJECT_ID === 'demo-smakota' && env.VITE_FIREBASE_USE_EMULATORS === 'true';
  const frames = ["'self'", 'https://' + defaultAuthDomain, authOrigin, ...recaptcha];
  const policy = (localEmulators: boolean) => [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "worker-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://aistudio.google.com",
    `script-src 'self' ${themeBootstrap} https://apis.google.com https://www.gstatic.com/recaptcha/ ${recaptcha.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    'frame-src ' + [...new Set([...frames, ...(localEmulators ? ['http://127.0.0.1:9099'] : [])])].join(' '),
    'connect-src ' + [...connections, ...(localEmulators ? ['http://127.0.0.1:9099', 'http://127.0.0.1:8088'] : [])].join(' '),
  ].join('; ');
  const publicPolicy = policy(false);
  const localPolicy = demo ? policy(true) : publicPolicy;

  // A worker loaded from an HTTP resource has its own CSP. Allow WASM only
  // there; the page policy still forbids compiling WebAssembly and evaluating JS.
  const ocrWorkerPolicy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'";
  return (req, res, next) => {
    res.set({
      'Content-Security-Policy': req.path === OCR_WORKER_PATH ? ocrWorkerPolicy
        : demo && ['localhost', '127.0.0.1'].includes(req.hostname) ? localPolicy : publicPolicy,
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Strict-Transport-Security': 'max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  };
}
