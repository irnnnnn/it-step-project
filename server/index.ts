import express from 'express';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsImport } from 'tsx/esm/api';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const dist = process.env.SMAKOTA_DIST ? path.resolve(process.env.SMAKOTA_DIST) : path.join(projectRoot, 'dist');
const webEntry = path.join(dist, 'index.html');
if (!(await stat(webEntry).catch(() => undefined))?.isFile()) {
  throw new Error('Smakota production build is missing. Run the build script from the repository root and include dist/index.html in the runtime source.');
}

const { createAssistantApp } = await tsImport('./assistant.ts', {
  parentURL: import.meta.url, tsconfig: path.join(projectRoot, 'tsconfig.json'),
}) as typeof import('./assistant');
const { app, close, diagnostics } = createAssistantApp({ ...process.env, NODE_ENV: 'production' });
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(webEntry));
const port = Number(process.env.PORT || 3000);
// Keep Cloud Run in startup, where CPU is allocated, while the bounded check runs.
await diagnostics;
app.listen(port, '0.0.0.0', () => process.stdout.write(`Smakota listening on port ${port}\n`)).once('close', close);
