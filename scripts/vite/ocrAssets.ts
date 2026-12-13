// Serves the local OCR engine (Tesseract.js worker, WebAssembly core and Ukrainian/English language data)
// from this app's own origin under /ocr/v7/. Nothing is fetched from a CDN at run time, and receipt photos
// never leave the device. In development the files are served from node_modules; a build copies them to dist.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { Plugin, ResolvedConfig } from 'vite';

import { OCR_BASE } from '../../src/lib/receipts/assetPaths.ts';

const require = createRequire(import.meta.url);
const packageDir = (name: string) => path.dirname(require.resolve(`${name}/package.json`));

/** Public file name -> source path. Only the LSTM cores are shipped: the app always uses OEM LSTM_ONLY. */
function ocrFiles(): Record<string, string> {
  const tesseract = packageDir('tesseract.js');
  const core = packageDir('tesseract.js-core');
  const files: Record<string, string> = {
    'worker.min.js': path.join(tesseract, 'dist/worker.min.js'),
    'tesseract.js.LICENSE.md': path.join(tesseract, 'LICENSE.md'),
    'tesseract.js-core.LICENSE': path.join(core, 'LICENSE'),
    'ukr.traineddata.gz': path.join(packageDir('@tesseract.js-data/ukr'), '4.0.0_best_int/ukr.traineddata.gz'),
    'eng.traineddata.gz': path.join(packageDir('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'),
  };
  for (const variant of ['tesseract-core-simd-lstm', 'tesseract-core-lstm']) {
    files[`${variant}.js`] = path.join(core, `${variant}.js`);
    files[`${variant}.wasm`] = path.join(core, `${variant}.wasm`);
  }
  return files;
}

const types: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.gz': 'application/octet-stream',
  '.md': 'text/plain; charset=utf-8', '': 'text/plain; charset=utf-8',
};

export function ocrAssets(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'smakota-local-ocr-assets',
    configResolved(resolved) { config = resolved; },
    configureServer(server) {
      const files = ocrFiles();
      server.middlewares.use((request, response, next) => {
        const url = request.url?.split('?')[0] ?? '';
        if (!url.startsWith(OCR_BASE)) return next();
        const source = files[url.slice(OCR_BASE.length)];
        if (!source || !fs.existsSync(source)) {
          response.statusCode = 404;
          response.end();
          return;
        }
        response.setHeader('Content-Type', types[path.extname(source)] ?? 'application/octet-stream');
        fs.createReadStream(source).pipe(response);
      });
    },
    closeBundle(error?: Error) {
      if (error || config.command !== 'build') return;
      const target = path.resolve(config.root, config.build.outDir, OCR_BASE.slice(1));
      fs.mkdirSync(target, { recursive: true });
      for (const [name, source] of Object.entries(ocrFiles())) fs.copyFileSync(source, path.join(target, name));
    },
  };
}
