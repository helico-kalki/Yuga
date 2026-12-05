import { openDB, type IDBPDatabase } from 'idb';
import type { AppId } from './apps';
import { migrateLegacyFile } from './legacy';
import { uid } from './utils';

export interface WorkspaceFile<T = unknown> {
  id: string;
  app: AppId;
  name: string;
  kind: string;
  createdAt: number;
  updatedAt: number;
  data: T;
  meta?: Record<string, unknown>;
}

const DB_NAME = 'yuga-workspace';
const DB_VERSION = 1;
const FILES = 'files';
const PREFS = 'prefs';

let dbPromise: Promise<IDBPDatabase | null> | null = null;
const memory = new Map<string, WorkspaceFile>();
let memoryMode = false;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = (async () => {
    try {
      const db = await openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(FILES)) {
            const store = db.createObjectStore(FILES, { keyPath: 'id' });
            store.createIndex('app', 'app');
            store.createIndex('updatedAt', 'updatedAt');
          }
          if (!db.objectStoreNames.contains(PREFS)) {
            db.createObjectStore(PREFS, { keyPath: 'key' });
          }
        },
      });
      // One-time migration from the old localStorage prototype, if present.
      try {
        const legacy = localStorage.getItem('yuga:files');
        if (legacy) {
          const files = JSON.parse(legacy) as WorkspaceFile[];
          const tx = db.transaction(FILES, 'readwrite');
          for (const f of files) if (f?.id) tx.store.put(f);
          await tx.done;
          localStorage.removeItem('yuga:files');
        }
      } catch {
        /* ignore malformed legacy data */
      }

      // Keep workspaces from before the Text/Canvas split readable.
      try {
        const tx = db.transaction(FILES, 'readwrite');
        const rows = (await tx.store.getAll()) as Parameters<typeof migrateLegacyFile>[0][];
        for (const row of rows) {
          const migrated = migrateLegacyFile(row);
          if (migrated) await tx.store.put(migrated);
        }
        await tx.done;
      } catch {
        /* a failed migration must not block the workspace */
      }
      return db;
    } catch {
      memoryMode = true;
      return null;
    }
  })();
  return dbPromise;
}

const emit = () =>
  window.dispatchEvent(new CustomEvent('yuga:files-changed'));

export function onFilesChanged(cb: () => void) {
  window.addEventListener('yuga:files-changed', cb);
  return () => window.removeEventListener('yuga:files-changed', cb);
}

export async function listFiles(app?: AppId): Promise<WorkspaceFile[]> {
  const db = await open();
  const files: WorkspaceFile[] = db
    ? await db.getAll(FILES)
    : [...memory.values()];
  return files
    .filter((f) => !app || f.app === app)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getFile<T = unknown>(id: string): Promise<WorkspaceFile<T> | undefined> {
  const db = await open();
  const file = db
    ? ((await db.get(FILES, id)) as WorkspaceFile<T> | undefined)
    : (memory.get(id) as WorkspaceFile<T> | undefined);
  return file;
}

export async function putFile<T = unknown>(file: WorkspaceFile<T>): Promise<void> {
  const db = await open();
  const next = { ...file, updatedAt: Date.now() };
  if (db) await db.put(FILES, next);
  else memory.set(next.id, next);
  emit();
}

export async function createFile<T = unknown>(
  input: Omit<WorkspaceFile<T>, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<WorkspaceFile<T>> {
  const now = Date.now();
  const file: WorkspaceFile<T> = {
    ...input,
    id: input.id ?? uid('f_'),
    createdAt: now,
    updatedAt: now,
  };
  await putFile(file);
  return file;
}

export async function deleteFile(id: string): Promise<void> {
  const db = await open();
  if (db) await db.delete(FILES, id);
  else memory.delete(id);
  emit();
}

export async function getPref<T = unknown>(key: string, fallback: T): Promise<T> {
  const db = await open();
  if (!db) {
    try {
      const raw = localStorage.getItem('yuga:pref:' + key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }
  const row = (await db.get(PREFS, key)) as { key: string; value: T } | undefined;
  return row ? row.value : fallback;
}

export async function setPref<T = unknown>(key: string, value: T): Promise<void> {
  const db = await open();
  if (!db) {
    localStorage.setItem('yuga:pref:' + key, JSON.stringify(value));
    return;
  }
  await db.put(PREFS, { key, value });
}

export const storageIsMemory = () => memoryMode;
