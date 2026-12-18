/**
 * Creates the 10 D1 cloud sync databases (D1 free plan: 10 databases,
 * 500 MB each) and writes their ids into wrangler.jsonc.
 *
 *   npm run d1:setup
 *
 * Needs a logged-in Wrangler (`npx wrangler login`). Running it again is safe:
 * existing databases are reused.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = resolve(root, 'wrangler.jsonc');
const SHARDS = 10;
const names = Array.from({ length: SHARDS }, (_, index) => `yuga-cloud-${index}`);

function wrangler(args, { capture = false } = {}) {
  const result = spawnSync('npx', ['wrangler', ...args], {
    cwd: root,
    shell: process.platform === 'win32',
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
  });
  return result;
}

function listDatabases() {
  const result = wrangler(['d1', 'list', '--json'], { capture: true });
  if (result.status !== 0) {
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error('Could not list D1 databases. Run `npx wrangler login` first.');
  }
  const text = result.stdout ?? '';
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end === -1) return [];
  try {
    const rows = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

let existing = listDatabases();
const byName = new Map(existing.map((row) => [row.name, row.uuid ?? row.id]));

for (const name of names) {
  if (byName.has(name)) continue;
  console.log(`Creating D1 database ${name} ...`);
  const result = wrangler(['d1', 'create', name]);
  if (result.status !== 0) {
    console.error(`Failed to create ${name}.`);
    process.exit(1);
  }
}

existing = listDatabases();
byName.clear();
for (const row of existing) byName.set(row.name, row.uuid ?? row.id);

const missing = names.filter((name) => !byName.get(name));
if (missing.length) {
  console.error(`Missing database ids for: ${missing.join(', ')}`);
  process.exit(1);
}

const block = [
  '  "d1_databases": [',
  ...names.map(
    (name, index) =>
      `    { "binding": "DB_${index}", "database_name": "${name}", "database_id": "${byName.get(name)}" }${index < SHARDS - 1 ? ',' : ''}`,
  ),
  '  ]',
].join('\n');

const config = readFileSync(configPath, 'utf8');
const existingBlock = /\n\s*"d1_databases": \[[\s\S]*?\n\s*\]/.exec(config);
let next;
if (existingBlock) {
  next = config.replace(existingBlock[0], `\n${block}`);
} else {
  const trimmed = config.replace(/\s+$/, '');
  const body = trimmed.slice(0, -1).replace(/\s+$/, '');
  next = `${body},\n${block}\n}\n`;
}
writeFileSync(configPath, next);

console.log(`Done. wrangler.jsonc now lists ${SHARDS} D1 bindings (DB_0 .. DB_${SHARDS - 1}).`);
console.log('Next: commit wrangler.jsonc, then deploy (`npm run deploy` or push to Cloudflare Workers Builds).');
console.log('The Worker creates the tables on first use; no migration step is needed.');
