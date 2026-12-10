import express from 'express';
import path from 'node:path';
import { createAssistantApp } from './assistant';

const { app, close } = createAssistantApp({ ...process.env, NODE_ENV: 'production' });
const dist = path.resolve(process.env.SMAKOTA_DIST || 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => process.stdout.write(`Smakota listening on port ${port}\n`)).once('close', close);
