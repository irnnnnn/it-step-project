import { closeSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { mergePriceSnapshots, validatePriceSnapshot } from '@/src/lib/priceSnapshot';

const target = fileURLToPath(new URL('../src/data/odesaPrices.json', import.meta.url));
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date());
const lock = `${target}.lock`;
let lockHandle: number | undefined;

try {
  const args = process.argv.slice(2);
  const files = args.filter((arg) => arg !== '--check');
  if (files.length !== 1 || files[0].startsWith('-') || args.length > 2) {
    throw new Error('Usage: npm run prices:update -- <snapshot.json> [--check]');
  }
  const checkOnly = args.includes('--check');
  const incoming = validatePriceSnapshot(JSON.parse(readFileSync(files[0], 'utf8')), SUPERMARKETS, today);
  if (!checkOnly) lockHandle = openSync(lock, 'wx');
  const existing = validatePriceSnapshot(JSON.parse(readFileSync(target, 'utf8')), SUPERMARKETS, today);
  const snapshot = mergePriceSnapshots(existing, incoming);
  if (!checkOnly) {
    const temporary = `${target}.${process.pid}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: 'wx' });
      renameSync(temporary, target);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  const count = Object.values(incoming.stores).reduce((sum, store) => sum + Object.keys(store).length, 0);
  console.log(`${checkOnly ? 'Validated' : 'Imported'} ${count} price records. Latest verification date: ${snapshot.checkedOn}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  if (lockHandle !== undefined) {
    closeSync(lockHandle);
    rmSync(lock, { force: true });
  }
}
