import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import { CloudService, CHUNK_CHARS } from '../backend/cloud/service.js';
import { openSqliteCloudRepository } from '../backend/local/sqliteRepository.js';
import { backupDatabaseFile } from '../backend/local/backup.js';
import { createLocalServer } from '../backend/local/server.js';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const MIGRATIONS = join(ROOT, 'migrations', 'sqlite');

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'yuga-local-test-'));
}

function openRepo(dir, extra = {}) {
  return openSqliteCloudRepository({
    databasePath: join(dir, 'data', 'yuga.sqlite'),
    migrationsDirectory: extra.migrationsDirectory || MIGRATIONS,
    backupDirectory: join(dir, 'data', 'backups'),
    ...extra,
  });
}

async function call(service, method, path, body, rawBody) {
  const init = { method, headers: {} };
  if (rawBody !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = rawBody;
  } else if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const url = new URL(`http://local${path}`);
  const response = await service.handle(new Request(url, init), url.pathname);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: response.status, json, text };
}

test('SQLite migrations create one database and run idempotently', () => {
  const dir = tempDir();
  try {
    const opened = openRepo(dir);
    assert.deepStrictEqual(opened.appliedMigrations, ['0001_initial.sql']);
    const db = new DatabaseSync(join(dir, 'data', 'yuga.sqlite'));
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => row.name);
    assert.ok(tables.includes('records'));
    assert.ok(tables.includes('chunks'));
    assert.ok(tables.includes('schema_migrations'));
    const journal = db.prepare('PRAGMA journal_mode').get();
    assert.equal(String(Object.values(journal)[0]).toLowerCase(), 'wal');
    const fk = db.prepare('PRAGMA foreign_keys').get();
    assert.equal(Number(Object.values(fk)[0]), 1);
    db.close();

    opened.close();
    const reopened = openRepo(dir);
    assert.deepStrictEqual(reopened.appliedMigrations, []);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('local cloud service stores, chunks, lists and deletes records', async () => {
  const dir = tempDir();
  const opened = openRepo(dir);
  const service = new CloudService(opened.repository);
  try {
    const put = await call(service, 'PUT', '/api/cloud/records/file%2Fdemo', {
      kind: 'file',
      updatedAt: 1234,
      value: 'hello',
    });
    assert.equal(put.status, 200);
    assert.deepEqual(put.json, { key: 'file/demo', shard: 0, size: 5, updatedAt: 1234 });

    const get = await call(service, 'GET', '/api/cloud/records/file%2Fdemo');
    assert.equal(get.status, 200);
    assert.equal(get.json.value, 'hello');
    assert.equal(get.json.kind, 'file');
    assert.equal(get.json.updatedAt, 1234);
    assert.equal(get.json.size, 5);
    assert.equal(get.json.deleted, false);
    assert.equal(get.json.shard, 0);

    const big = 'a'.repeat(CHUNK_CHARS + 1);
    const bigPut = await call(service, 'PUT', '/api/cloud/records/pref%2Fbig', {
      kind: 'pref',
      value: big,
    });
    assert.equal(bigPut.status, 200);
    assert.equal(bigPut.json.size, CHUNK_CHARS + 1);
    const bigGet = await call(service, 'GET', '/api/cloud/records/pref%2Fbig');
    assert.equal(bigGet.json.value, big);

    const db = new DatabaseSync(join(dir, 'data', 'yuga.sqlite'));
    const chunkCount = db
      .prepare('SELECT COUNT(*) AS count FROM chunks WHERE key = ?')
      .get('pref/big').count;
    assert.equal(Number(chunkCount), 2);
    db.close();

    const list = await call(service, 'GET', '/api/cloud/records');
    assert.equal(list.json.records.length, 2);
    assert.deepEqual(
      list.json.records.map((row) => row.key).sort(),
      ['file/demo', 'pref/big'],
    );

    const status = await call(service, 'GET', '/api/cloud/status');
    assert.equal(status.json.configured, true);
    assert.equal(status.json.shardCount, 1);
    assert.equal(status.json.totalBytes, 5 + CHUNK_CHARS + 1);
    assert.equal(status.json.shards.length, 1);
    assert.equal(status.json.shards[0].records, 2);

    const del = await call(service, 'DELETE', '/api/cloud/records/file%2Fdemo');
    assert.equal(del.status, 200);
    assert.equal(typeof del.json.deletedAt, 'number');
    const afterDelete = await call(service, 'GET', '/api/cloud/records/file%2Fdemo');
    assert.equal(afterDelete.json.deleted, true);
    assert.equal(afterDelete.json.value, null);
    assert.equal(afterDelete.json.size, 0);

    const missingDelete = await call(service, 'DELETE', '/api/cloud/records/pref%2Fmissing');
    assert.equal(missingDelete.status, 200);
    const tombstone = await call(service, 'GET', '/api/cloud/records/pref%2Fmissing');
    assert.equal(tombstone.json.deleted, true);
    assert.equal(tombstone.json.value, null);

    const statusAfter = await call(service, 'GET', '/api/cloud/status');
    assert.equal(statusAfter.json.totalBytes, CHUNK_CHARS + 1);
  } finally {
    opened.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('local cloud service validates requests and reports errors', async () => {
  const dir = tempDir();
  const opened = openRepo(dir);
  const service = new CloudService(opened.repository);
  try {
    const invalidJson = await call(service, 'PUT', '/api/cloud/records/file%2Fx', undefined, '{');
    assert.equal(invalidJson.status, 400);
    assert.equal(invalidJson.json.error, 'Invalid JSON body.');

    const noValue = await call(service, 'PUT', '/api/cloud/records/file%2Fx', { kind: 'file' });
    assert.equal(noValue.status, 400);
    assert.equal(noValue.json.error, 'Body must contain a string value.');

    const longKey = 'k'.repeat(513);
    const badKey = await call(service, 'PUT', `/api/cloud/records/${encodeURIComponent(longKey)}`, {
      value: 'x',
    });
    assert.equal(badKey.status, 400);
    assert.equal(badKey.json.error, 'Invalid record key.');

    const missing = await call(service, 'GET', '/api/cloud/records/file%2Fmissing');
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error, 'Record not found.');

    const method = await call(service, 'POST', '/api/cloud/status');
    assert.equal(method.status, 405);

    const notFound = await call(service, 'GET', '/api/cloud/unknown');
    assert.equal(notFound.status, 404);
  } finally {
    opened.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('data persists after reopen and a pending migration creates a backup', async () => {
  const dir = tempDir();
  const migrations = join(dir, 'migrations');
  mkdirSync(migrations, { recursive: true });
  copyFileSync(join(MIGRATIONS, '0001_initial.sql'), join(migrations, '0001_initial.sql'));

  let opened = openRepo(dir, { migrationsDirectory: migrations });
  let service = new CloudService(opened.repository);
  try {
    const put = await call(service, 'PUT', '/api/cloud/records/file%2Fkeep', {
      kind: 'file',
      value: 'keep me',
      updatedAt: 42,
    });
    assert.equal(put.status, 200);
    opened.close();

    writeFileSync(
      join(migrations, '0002_extra_index.sql'),
      'CREATE INDEX IF NOT EXISTS idx_records_kind ON records(kind);\n',
    );
    opened = openRepo(dir, { migrationsDirectory: migrations });
    assert.deepEqual(opened.appliedMigrations, ['0002_extra_index.sql']);
    assert.ok(opened.backupFile && existsSync(opened.backupFile), 'backup file must exist');

    const backupDb = new DatabaseSync(opened.backupFile);
    const row = backupDb.prepare('SELECT key FROM records').get();
    assert.equal(row.key, 'file/keep');
    backupDb.close();

    service = new CloudService(opened.repository);
    const get = await call(service, 'GET', '/api/cloud/records/file%2Fkeep');
    assert.equal(get.json.value, 'keep me');
  } finally {
    opened.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

async function listen(server) {
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  return server.address().port;
}

test('local HTTP server serves the app, keeps auth disabled and relays collab', async () => {
  const dir = tempDir();
  const dist = join(dir, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Yuga test</title>');
  writeFileSync(join(dist, 'assets', 'app.js'), 'console.log("ok");');

  const upstream = createServer((req, res) => {
    if (req.url === '/api/mail/status') {
      res.writeHead(200, { 'content-type': 'application/json', 'content-security-policy': 'x' });
      res.end(JSON.stringify({ configured: false, method: req.method }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'upstream missing' }));
  });
  const upstreamPort = await listen(upstream);

  const app = createLocalServer({
    platform: 'local',
    host: '127.0.0.1',
    port: 0,
    databasePath: join(dir, 'data', 'yuga.sqlite'),
    migrationsDirectory: MIGRATIONS,
    backupDirectory: join(dir, 'data', 'backups'),
    distDir: dist,
    apiOrigin: `http://127.0.0.1:${upstreamPort}`,
  });
  const address = await app.start();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Yuga test/);

    const asset = await fetch(`${base}/assets/app.js`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type'), /javascript/);

    const spa = await fetch(`${base}/some/app/route`);
    assert.equal(spa.status, 200);
    assert.match(await spa.text(), /Yuga test/);

    const traversal = await fetch(`${base}/..%2Fdata%2Fyuga.sqlite`);
    assert.equal(traversal.status, 404);

    const auth = await fetch(`${base}/api/auth/login`, { method: 'POST', body: '{}' });
    assert.equal(auth.status, 404);
    assert.deepEqual(await auth.json(), { error: 'Not found.' });

    const put = await fetch(`${base}/api/cloud/records/file%2Fhttp`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'file', value: 'from http', updatedAt: 7 }),
    });
    assert.equal(put.status, 200);
    const get = await fetch(`${base}/api/cloud/records/file%2Fhttp`);
    assert.equal(get.status, 200);
    assert.equal((await get.json()).value, 'from http');

    const mail = await fetch(`${base}/api/mail/status`);
    assert.equal(mail.status, 200);
    assert.equal(mail.headers.get('content-security-policy'), null);
    assert.equal(mail.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await mail.json(), { configured: false, method: 'GET' });

    const collabPlain = await fetch(`${base}/api/collab/room1`);
    assert.equal(collabPlain.status, 426);

    const wsUrl = `${base.replace('http', 'ws')}/api/collab/room1`;
    const ws1 = new WebSocket(wsUrl);
    const ws2 = new WebSocket(wsUrl);
    await Promise.all([
      new Promise((resolveOpen) => ws1.once('open', resolveOpen)),
      new Promise((resolveOpen) => ws2.once('open', resolveOpen)),
    ]);
    const received = new Promise((resolveMessage) => ws2.once('message', (data) => resolveMessage(data.toString())));
    ws1.send(JSON.stringify({ type: 'hello' }));
    assert.equal(await received, JSON.stringify({ type: 'hello' }));
    ws1.close();
    ws2.close();
  } finally {
    await app.close();
    await new Promise((resolveClose) => upstream.close(resolveClose));
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('manual backup writes a readable SQLite copy', async () => {
  const dir = tempDir();
  const opened = openRepo(dir);
  const service = new CloudService(opened.repository);
  try {
    const put = await call(service, 'PUT', '/api/cloud/records/settings', {
      kind: 'settings',
      value: '{"theme":"dark"}',
    });
    assert.equal(put.status, 200);
    const target = backupDatabaseFile({
      databasePath: join(dir, 'data', 'yuga.sqlite'),
      backupDirectory: join(dir, 'data', 'backups'),
    });
    assert.ok(existsSync(target));
    const db = new DatabaseSync(target);
    assert.equal(db.prepare('SELECT data FROM chunks WHERE key = ?').get('settings').data, '{"theme":"dark"}');
    db.close();
  } finally {
    opened.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('platform selection rejects a mismatched backend', () => {
  assert.throws(
    () =>
      createLocalServer({
        platform: 'cloudflare',
        databasePath: ':memory:',
        migrationsDirectory: MIGRATIONS,
      }),
    /APP_PLATFORM="cloudflare"/,
  );
});
