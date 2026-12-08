import { appendFileSync, closeSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { getLocalPriceDate, getPriceImportReview, mergePriceSnapshots, validatePriceSnapshot } from '@/src/lib/priceSnapshot';

const target = fileURLToPath(new URL('../src/data/odesaPrices.json', import.meta.url));
const today = getLocalPriceDate();
const lock = `${target}.lock`;
let lockHandle: number | undefined;
let journal: string | undefined;

function formatSnapshot(snapshot: ReturnType<typeof mergePriceSnapshots>) {
  const stores = Object.entries(snapshot.stores).map(([store, rows]) => {
    const offers = Object.entries(rows).sort(([a], [b]) => a.localeCompare(b)).map(([id, row]) => {
      const fields = Object.entries(row).map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`);
      return `      ${JSON.stringify(id)}: {${fields.join(', ')}}`;
    });
    return `    ${JSON.stringify(store)}: {\n${offers.join(',\n')}\n    }`;
  });
  const header = JSON.stringify({ region: snapshot.region, status: snapshot.status, checkedOn: snapshot.checkedOn }, null, 2);
  return `${header.slice(0, -2)},\n  "stores": {\n${stores.join(',\n')}\n  }\n}\n`;
}

function log(result: Record<string, unknown>) {
  const line = JSON.stringify({ date: today, ...result });
  console.log(line);
  if (journal) appendFileSync(journal, `${line}\n`);
}

try {
  const args = process.argv.slice(2);
  const files = args.filter((arg) => !arg.startsWith('--'));
  const journalOptions = args.filter((arg) => arg.startsWith('--journal='));
  if (files.length !== 1 || files[0].startsWith('-') || journalOptions.length > 1 ||
    args.some((arg) => arg.startsWith('--') && arg !== '--check' && !arg.startsWith('--journal='))) {
    throw new Error('Usage: npm run prices:update -- <snapshot.json> [--check] [--journal=path.jsonl]');
  }
  const journalPath = journalOptions[0]?.slice('--journal='.length);
  if (journalPath) {
    if (!journalPath.endsWith('.jsonl')) throw new Error('The journal must be a separate .jsonl file.');
    appendFileSync(journalPath, '');
    journal = journalPath;
  }
  const checkOnly = args.includes('--check');
  const incoming = validatePriceSnapshot(JSON.parse(readFileSync(files[0], 'utf8')), SUPERMARKETS, today, true);
  if (!checkOnly) lockHandle = openSync(lock, 'wx');
  const existing = validatePriceSnapshot(JSON.parse(readFileSync(target, 'utf8')), SUPERMARKETS, today);
  const pending = getPriceImportReview(existing, incoming);
  if (pending.length) throw new Error(`Check the pack, basis or unit price and add a reviewNote to confirmed records: ${pending.join(', ')}`);
  const snapshot = mergePriceSnapshots(existing, incoming);
  if (!checkOnly) {
    const temporary = `${target}.${process.pid}.tmp`;
    try {
      writeFileSync(temporary, formatSnapshot(snapshot), { flag: 'wx' });
      renameSync(temporary, target);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  const count = Object.values(incoming.stores).reduce((sum, store) => sum + Object.keys(store).length, 0);
  log({ status: checkOnly ? 'validated' : 'imported', count, latestVerification: snapshot.checkedOn,
    stores: Object.fromEntries(Object.entries(incoming.stores).map(([store, rows]) => [store, Object.keys(rows).length])) });
} catch (error) {
  log({ status: 'failed', error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
} finally {
  if (lockHandle !== undefined) {
    closeSync(lockHandle);
    rmSync(lock, { force: true });
  }
}
