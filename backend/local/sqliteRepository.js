import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { HttpError } from '../http.js';
import { metaOf } from '../cloud/service.js';
import { runMigrations } from './migrate.js';

const RECORD_COLUMNS = 'key, kind, updated_at, size, deleted, deleted_at';
const DEFAULT_MAX_BYTES = 10_000_000_000;

/**
 * SQLite adapter for the Raspberry Pi. One database file holds all records;
 * there is no sharding. Writes run in an immediate transaction so the record
 * and all its chunks change together.
 */
export class SqliteCloudRepository {
  constructor(db, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
    this.db = db;
    this.maxBytes = maxBytes;
    this.statements = {
      record: db.prepare(`SELECT ${RECORD_COLUMNS} FROM records WHERE key = ?`),
      chunks: db.prepare('SELECT data FROM chunks WHERE key = ? ORDER BY idx ASC'),
      deleteChunks: db.prepare('DELETE FROM chunks WHERE key = ?'),
      upsertRecord: db.prepare(
        `INSERT INTO records (key, kind, updated_at, size, deleted, deleted_at)
         VALUES (?, ?, ?, ?, 0, NULL)
         ON CONFLICT(key) DO UPDATE SET
           kind = excluded.kind,
           updated_at = excluded.updated_at,
           size = excluded.size,
           deleted = 0,
           deleted_at = NULL`,
      ),
      insertChunk: db.prepare('INSERT INTO chunks (key, idx, data) VALUES (?, ?, ?)'),
      markDeleted: db.prepare(
        `UPDATE records SET deleted = 1, deleted_at = ?, size = 0, updated_at = ?
         WHERE key = ?`,
      ),
      insertTombstone: db.prepare(
        `INSERT INTO records (key, kind, updated_at, size, deleted, deleted_at)
         VALUES (?, '', ?, 0, 1, ?)
         ON CONFLICT(key) DO UPDATE SET deleted = 1, deleted_at = excluded.deleted_at, size = 0`,
      ),
    };
  }

  isConfigured() {
    return true;
  }

  async status() {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS records, COALESCE(SUM(size), 0) AS bytes
         FROM records WHERE deleted = 0`,
      )
      .get();
    const records = Number(row?.records) || 0;
    const bytes = Number(row?.bytes) || 0;
    return {
      configured: true,
      shardCount: 1,
      maxShardBytes: this.maxBytes,
      totalBytes: bytes,
      totalBytesMax: this.maxBytes,
      shards: [{ index: 0, records, bytes, maxBytes: this.maxBytes }],
    };
  }

  async list() {
    const rows = this.db.prepare(`SELECT ${RECORD_COLUMNS} FROM records`).all();
    return {
      configured: true,
      records: rows.map((row) => metaOf(row, 0, row.key)),
    };
  }

  async get(key) {
    const row = this.statements.record.get(key);
    if (!row) return null;
    const meta = metaOf(row, 0, key);
    if (meta.deleted) return { meta, value: null };
    const chunks = this.statements.chunks.all(key);
    return { meta, value: chunks.map((chunk) => chunk.data).join('') };
  }

  async put(key, { kind, updatedAt, size, chunks }) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.statements.record.get(key);
      const existingSize = existing && !existing.deleted ? Number(existing.size) || 0 : 0;
      const usage = this.db
        .prepare('SELECT COALESCE(SUM(size), 0) AS bytes FROM records WHERE deleted = 0')
        .get();
      const used = Number(usage?.bytes) || 0;
      if (used - existingSize + size > this.maxBytes) {
        throw new HttpError(507, 'All cloud databases are full.');
      }

      this.statements.deleteChunks.run(key);
      this.statements.upsertRecord.run(key, kind, updatedAt, size);
      chunks.forEach((data, index) => {
        this.statements.insertChunk.run(key, index, data);
      });
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return { shard: 0 };
  }

  async delete(key) {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.statements.record.get(key);
      this.statements.deleteChunks.run(key);
      if (existing) {
        this.statements.markDeleted.run(now, now, key);
      } else {
        this.statements.insertTombstone.run(key, now, now);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return { deletedAt: now };
  }

  close() {
    this.db.close();
  }
}

/**
 * Opens the local database, applies SQLite settings and runs migrations.
 * Returns the repository plus metadata for startup logs.
 */
export function openSqliteCloudRepository({
  databasePath,
  migrationsDirectory,
  backupDirectory,
  maxBytes = Number(process.env.LOCAL_MAX_BYTES) || DEFAULT_MAX_BYTES,
}) {
  if (!databasePath) throw new Error('databasePath is required.');
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA busy_timeout = 5000');
  const migration = runMigrations(db, {
    directory: migrationsDirectory,
    backupDirectory,
  });
  const repository = new SqliteCloudRepository(db, { maxBytes });
  return {
    repository,
    appliedMigrations: migration.applied,
    backupFile: migration.backup,
    close: () => repository.close(),
  };
}
