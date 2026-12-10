import { diagnosticsTimeoutMs, runAssistantDiagnostics } from './assistantDiagnostics';

const timer = setTimeout(() => {
  console.error('Assistant diagnostics: timed out.');
  process.exit(1);
}, diagnosticsTimeoutMs);
try {
  const result = await runAssistantDiagnostics({ ...process.env, NODE_ENV: 'production' });
  console.log(JSON.stringify(result));
  if (!result.ready) process.exitCode = 1;
} catch {
  console.error('Assistant diagnostics: unavailable.');
  process.exitCode = 1;
} finally { clearTimeout(timer); }
