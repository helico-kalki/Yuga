import { HttpError } from '../http.js';
import { MAX_KEY_LENGTH, metaOf } from './service.js';

/**
 * Cloudflare D1 adapter. The sharding behavior is unchanged from the original
 * Worker: FNV-1a key hash chooses a shard, records spill to the next shard when
 * the chosen one is full, and records larger than a row are stored in chunks.
 */

/** D1 free plan: at most 10 databases, 500 MB each. */
const SHARD_COUNT = 10;
/** 500 MB decimal stays safely below the 500 MiB (524,288,000 bytes) D1 cap. */
const MAX_SHARD_BYTES = 500_000_000;

const RECORD_COLUMNS = 'key, kind, updated_at, size, deleted, deleted_at';
const encoder = new TextEncoder();
const schemaReady = new WeakSet();

async function ensureSchema(db) {
  if (schemaReady.has(db)) return db;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS records (
        key TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        size INTEGER NOT NULL DEFAULT 0,
        deleted INTEGER NOT NULL DEFAULT 0,
        deleted_at INTEGER
      )`,
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS chunks (
        key TEXT NOT NULL,
        idx INTEGER NOT NULL,
        data TEXT NOT NULL,
        PRIMARY KEY (key, idx)
      )`,
    ),
  ]);
  schemaReady.add(db);
  return db;
}

/** All configured shards in index order; fewer than 10 work too. */
function shardsOf(env) {
  const shards = [];
  for (let index = 0; index < SHARD_COUNT; index += 1) {
    const db = env[`DB_${index}`];
    if (db) shards.push({ index, db });
  }
  return shards;
}

/** FNV-1a: stable shard choice for a record key. */
function hashKey(key) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

async function usedBytes(db) {
  const row = await db
    .prepare('SELECT COALESCE(SUM(size), 0) AS bytes FROM records WHERE deleted = 0')
    .first();
  return Number(row?.bytes) || 0;
}

/** Find a record in any shard. Returns null when the key is new. */
async function locate(shards, key) {
  for (const shard of shards) {
    await ensureSchema(shard.db);
    const row = await shard.db
      .prepare(`SELECT ${RECORD_COLUMNS} FROM records WHERE key = ?`)
      .bind(key)
      .first();
    if (row) return { shard, row };
  }
  return null;
}

/** Order shards for a key: its hash shard first, then the rest in a ring. */
function shardOrder(shards, key) {
  if (!shards.length) return [];
  const start = hashKey(key) % SHARD_COUNT;
  const byIndex = new Map(shards.map((shard) => [shard.index, shard]));
  const ordered = [];
  for (let step = 0; step < SHARD_COUNT; step += 1) {
    const shard = byIndex.get((start + step) % SHARD_COUNT);
    if (shard) ordered.push(shard);
  }
  return ordered;
}

export class D1CloudRepository {
  constructor(env) {
    this.env = env;
  }

  isConfigured() {
    return shardsOf(this.env).length > 0;
  }

  async status() {
    const shards = shardsOf(this.env);
    if (!shards.length) {
      return {
        configured: false,
        shardCount: 0,
        maxShardBytes: MAX_SHARD_BYTES,
        totalBytes: 0,
        totalBytesMax: 0,
        shards: [],
      };
    }
    const rows = await Promise.all(
      shards.map(async (shard) => {
        await ensureSchema(shard.db);
        const row = await shard.db
          .prepare(
            `SELECT COUNT(*) AS records, COALESCE(SUM(size), 0) AS bytes
             FROM records WHERE deleted = 0`,
          )
          .first();
        return {
          index: shard.index,
          records: Number(row?.records) || 0,
          bytes: Number(row?.bytes) || 0,
          maxBytes: MAX_SHARD_BYTES,
        };
      }),
    );
    const totalBytes = rows.reduce((sum, row) => sum + row.bytes, 0);
    return {
      configured: true,
      shardCount: shards.length,
      maxShardBytes: MAX_SHARD_BYTES,
      totalBytes,
      totalBytesMax: shards.length * MAX_SHARD_BYTES,
      shards: rows,
    };
  }

  async list() {
    const shards = shardsOf(this.env);
    if (!shards.length) return { configured: false, records: [] };
    const records = [];
    for (const shard of shards) {
      await ensureSchema(shard.db);
      const { results } = await shard.db
        .prepare(`SELECT ${RECORD_COLUMNS} FROM records`)
        .all();
      for (const row of results ?? []) {
        records.push(metaOf(row, shard.index, row.key));
      }
    }
    return { configured: true, records };
  }

  async get(key) {
    const shards = shardsOf(this.env);
    const hit = await locate(shards, key);
    if (!hit) return null;
    const meta = metaOf(hit.row, hit.shard.index, key);
    if (meta.deleted) return { meta, value: null };
    const { results } = await hit.shard.db
      .prepare('SELECT data FROM chunks WHERE key = ? ORDER BY idx ASC')
      .bind(key)
      .all();
    const value = (results ?? []).map((row) => row.data).join('');
    return { meta, value };
  }

  async put(key, { kind, updatedAt, size, chunks }) {
    const shards = shardsOf(this.env);
    const existing = await locate(shards, key);
    const existingSize = existing && !existing.row.deleted ? Number(existing.row.size) || 0 : 0;

    let target = null;
    if (existing) {
      const used = await usedBytes(existing.shard.db);
      if (used - existingSize + size <= MAX_SHARD_BYTES) target = existing.shard;
    }
    if (!target) {
      for (const shard of shardOrder(shards, key)) {
        if (existing && shard.index === existing.shard.index) continue;
        await ensureSchema(shard.db);
        const used = await usedBytes(shard.db);
        if (used + size <= MAX_SHARD_BYTES) {
          target = shard;
          break;
        }
      }
    }
    if (!target) throw new HttpError(507, 'All cloud databases are full.');

    const statements = [
      target.db.prepare('DELETE FROM chunks WHERE key = ?').bind(key),
      target.db
        .prepare(
          `INSERT INTO records (key, kind, updated_at, size, deleted, deleted_at)
           VALUES (?, ?, ?, ?, 0, NULL)
           ON CONFLICT(key) DO UPDATE SET
             kind = excluded.kind,
             updated_at = excluded.updated_at,
             size = excluded.size,
             deleted = 0,
             deleted_at = NULL`,
        )
        .bind(key, kind, updatedAt, size),
      ...chunks.map((data, index) =>
        target.db.prepare('INSERT INTO chunks (key, idx, data) VALUES (?, ?, ?)').bind(key, index, data),
      ),
    ];
    await target.db.batch(statements);

    /* A record that outgrew its first shard moves to a new one. */
    if (existing && existing.shard.index !== target.index) {
      await existing.shard.db.batch([
        existing.shard.db.prepare('DELETE FROM chunks WHERE key = ?').bind(key),
        existing.shard.db.prepare('DELETE FROM records WHERE key = ?').bind(key),
      ]);
    }
    return { shard: target.index };
  }

  async delete(key) {
    const shards = shardsOf(this.env);
    const now = Date.now();
    const existing = await locate(shards, key);
    if (existing) {
      await existing.shard.db.batch([
        existing.shard.db.prepare('DELETE FROM chunks WHERE key = ?').bind(key),
        existing.shard.db
          .prepare(
            `UPDATE records SET deleted = 1, deleted_at = ?, size = 0, updated_at = ?
             WHERE key = ?`,
          )
          .bind(now, now, key),
      ]);
      return { deletedAt: now };
    }

    /* Keep a tombstone so other devices learn about the delete. */
    const target = shardOrder(shards, key)[0];
    await ensureSchema(target.db);
    await target.db
      .prepare(
        `INSERT INTO records (key, kind, updated_at, size, deleted, deleted_at)
         VALUES (?, '', ?, 0, 1, ?)
         ON CONFLICT(key) DO UPDATE SET deleted = 1, deleted_at = excluded.deleted_at, size = 0`,
      )
      .bind(key, now, now)
      .run();
    return { deletedAt: now };
  }
}

export { SHARD_COUNT, MAX_SHARD_BYTES, MAX_KEY_LENGTH };
