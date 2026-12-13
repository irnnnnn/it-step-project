import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {defineConfig, loadEnv, type ResolvedConfig} from 'vite';
import { ocrAssets } from './scripts/vite/ocrAssets.ts';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const publicEnvKeys = [
  'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID', 'VITE_FIREBASE_STORAGE_BUCKET', 'VITE_FIREBASE_MEASUREMENT_ID',
  'VITE_FIREBASE_USE_EMULATORS', 'VITE_APP_VERSION',
];

export default defineConfig(({ mode }) => {
  let buildConfig: ResolvedConfig;
  const publicEnv = loadEnv(mode, projectRoot, ['VITE_FIREBASE_', 'VITE_APP_VERSION']);
  return {
    root: projectRoot,
    envPrefix: [],
    define: Object.fromEntries(publicEnvKeys.filter((key) => publicEnv[key] !== undefined)
      .map((key) => [`import.meta.env.${key}`, JSON.stringify(publicEnv[key])])),
    plugins: [
      react(),
      tailwindcss(),
      ocrAssets(),
      {
        name: 'smakota-assistant-api',
        apply: 'serve',
        async configureServer(server) {
          const { tsImport } = await import('tsx/esm/api');
          const { createAssistantApp } = await tsImport('./server/assistant.ts', {
            parentURL: import.meta.url, tsconfig: path.join(projectRoot, 'tsconfig.json'),
          }) as typeof import('./server/assistant');
          const { app, close, diagnostics } = createAssistantApp({ ...loadEnv(mode, projectRoot, ''), ...process.env });
          await diagnostics;
          server.middlewares.use(app);
          server.httpServer?.once('close', close);
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        configResolved(config) { buildConfig = config; },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(buildConfig.root, buildConfig.build.outDir);
          const srcAssets = path.resolve(buildConfig.root, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': projectRoot,
        'lucide-react': path.resolve(projectRoot, 'src/components/ui/lucide-icons.tsx'),
      },
    },
    server: {
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*.sqlite*', '**/server/**'] },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
