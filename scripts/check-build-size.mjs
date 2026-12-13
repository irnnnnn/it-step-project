import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const maxBytes = 200_000_000;
const output = path.resolve(process.argv[2] ?? 'dist');

async function sizeOf(directory) {
  let bytes = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) bytes += await sizeOf(filename);
    else if (entry.isFile()) bytes += (await stat(filename)).size;
    else throw new Error(`Unexpected artifact entry: ${filename}`);
  }
  return bytes;
}

if (!(await stat(path.join(output, 'index.html'))).isFile()) throw new Error('Production index.html is missing');
const bytes = await sizeOf(output);
console.log(`Production dist: ${bytes.toLocaleString('en-US')} bytes (budget: ${maxBytes.toLocaleString('en-US')})`);
if (!bytes || bytes > maxBytes) process.exitCode = 1;
