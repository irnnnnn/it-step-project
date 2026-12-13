import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const modulesDir = path.join(root, 'node_modules');
const isProdOnlyInstall = !fs.existsSync(path.join(modulesDir, 'typescript'));

function shouldRemove(name) {
  if (name.endsWith('.map')) return true;
  if (isProdOnlyInstall && (name.endsWith('.d.ts') || name.endsWith('.d.mts') || name.endsWith('.d.cts'))) {
    return true;
  }
  return false;
}

function prune(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      prune(full);
    } else if (entry.isFile() && shouldRemove(entry.name)) {
      fs.rmSync(full, { force: true });
    }
  }
}

if (fs.existsSync(modulesDir)) {
  prune(modulesDir);
}
