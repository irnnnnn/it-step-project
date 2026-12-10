import { writeSync } from 'node:fs';
import { runAssistantDiagnostics } from './assistantDiagnostics';

const result = await runAssistantDiagnostics({ ...process.env, NODE_ENV: 'production' }, {
  emit: (event) => writeSync(1, JSON.stringify(event) + '\n'),
});
// The standalone CLI can exit after its deadline even if an underlying RPC is still unwinding.
process.exit(result.ready ? 0 : 1);
