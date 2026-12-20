import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));

/** Creates a consistent SQLite backup with VACUUM INTO. */
export function backupDatabaseFile({ databasePath, backupDirectory } = {}) {
  const dbPath = resolve(
    databasePath ?? process.env.DATABASE_PATH ?? join(ROOT, 'data', 'yuga.sqlite'),
  );
  const backupDir = resolve(
    backupDirectory ?? process.env.BACKUP_DIR ?? join(dirname(dbPath), 'backups'),
  );
  mkdirSync(backupDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = join(backupDir, `yuga-manual-${stamp}.sqlite`);
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    return target;
  } finally {
    db.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  try {
    const target = backupDatabaseFile();
    console.log(`[yuga-local] backup written: ${target}`);
  } catch (error) {
    console.error(`[yuga-local] backup failed: ${error.message}`);
    process.exit(1);
  }
}
