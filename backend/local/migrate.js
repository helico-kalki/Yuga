import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATION_FILE = /^(\d+)_.*\.sql$/;

function ensureMigrationTable(db) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )`,
  );
}

function backupDatabase(db, backupDir) {
  mkdirSync(backupDir, { recursive: true });
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = join(backupDir, `yuga-${stamp}.sqlite`);
  const escaped = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  return target;
}

/**
 * Runs pending SQL migrations in filename order, each in its own transaction.
 * Existing databases get a backup before any pending migration is applied.
 */
export function runMigrations(db, { directory, backupDirectory } = {}) {
  if (!directory) throw new Error('Migration directory is required.');
  ensureMigrationTable(db);
  const files = readdirSync(directory)
    .filter((name) => MIGRATION_FILE.test(name))
    .sort((a, b) => a.localeCompare(b));

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const applied = new Set(appliedRows.map((row) => String(row.version)));
  const pending = files.filter((name) => !applied.has(name));
  if (!pending.length) return { applied: [], backup: null };

  let backup = null;
  if (applied.size > 0 && backupDirectory) {
    backup = backupDatabase(db, backupDirectory);
  }

  for (const file of pending) {
    const sql = readFileSync(join(directory, file), 'utf8');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        file,
        Date.now(),
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }
  return { applied: pending, backup };
}
