import { openDB, type IDBPDatabase } from 'idb';
import type { AppId } from './apps';
import { migrateLegacyFile } from './legacy';
import { uid } from './utils';

export interface WorkspaceFile<T = unknown> {
  id: string;
  app: AppId;
  name: string;
  kind: string;
  /** Optional folder assignment; files without one live at the root. */
  folderId?: string | null;
  createdAt: number;
  updatedAt: number;
  data: T;
  meta?: Record<string, unknown>;
}

export interface WorkspaceFolder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

const DB_NAME = 'yuga-workspace';
const DB_VERSION = 2;
const FILES = 'files';
const FOLDERS = 'folders';
const PREFS = 'prefs';

let dbPromise: Promise<IDBPDatabase | null> | null = null;
const memory = new Map<string, WorkspaceFile>();
const memoryFolders = new Map<string, WorkspaceFolder>();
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
          if (!db.objectStoreNames.contains(FOLDERS)) {
            db.createObjectStore(FOLDERS, { keyPath: 'id' });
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

const emit = () => {
  window.dispatchEvent(new CustomEvent('yuga:files-changed'));
  // The desk runs in the parent frame and keeps tab chips in sync.
  try {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'yuga:files-changed' }, window.location.origin);
    }
  } catch {
    /* cross-frame messaging may be blocked in unusual hosts */
  }
};
const emitFolders = () =>
  window.dispatchEvent(new CustomEvent('yuga:folders-changed'));

export function onFilesChanged(cb: () => void) {
  window.addEventListener('yuga:files-changed', cb);
  return () => window.removeEventListener('yuga:files-changed', cb);
}

export function onFoldersChanged(cb: () => void) {
  window.addEventListener('yuga:folders-changed', cb);
  return () => window.removeEventListener('yuga:folders-changed', cb);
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

/** Rename a file without treating the rename as a document edit. */
export async function renameFile(id: string, name: string): Promise<void> {
  const db = await open();
  const file = db
    ? ((await db.get(FILES, id)) as WorkspaceFile | undefined)
    : memory.get(id);
  if (!file) return;
  const next = { ...file, name };
  if (db) await db.put(FILES, next);
  else memory.set(id, next);
  emit();
}

/** Patch presentation metadata without bumping the file's modified time. */
export async function updateFileMeta(
  id: string,
  patch: Record<string, unknown | null>,
): Promise<void> {
  const db = await open();
  const file = db
    ? ((await db.get(FILES, id)) as WorkspaceFile | undefined)
    : memory.get(id);
  if (!file) return;
  const meta = { ...file.meta };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete meta[key];
    else meta[key] = value;
  }
  const next = { ...file, meta };
  if (db) await db.put(FILES, next);
  else memory.set(id, next);
  emit();
}

export async function listFolders(): Promise<WorkspaceFolder[]> {
  const db = await open();
  const folders: WorkspaceFolder[] = db
    ? await db.getAll(FOLDERS)
    : [...memoryFolders.values()];
  return folders.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export async function createFolder(name: string): Promise<WorkspaceFolder> {
  const db = await open();
  const now = Date.now();
  const folder: WorkspaceFolder = { id: uid('fold_'), name, createdAt: now, updatedAt: now };
  if (db) await db.put(FOLDERS, folder);
  else memoryFolders.set(folder.id, folder);
  emitFolders();
  return folder;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const db = await open();
  const folder = db
    ? ((await db.get(FOLDERS, id)) as WorkspaceFolder | undefined)
    : memoryFolders.get(id);
  if (!folder) return;
  const next = { ...folder, name, updatedAt: Date.now() };
  if (db) await db.put(FOLDERS, next);
  else memoryFolders.set(id, next);
  emitFolders();
}

export async function deleteFolder(id: string): Promise<void> {
  const db = await open();
  if (db) {
    const tx = db.transaction([FILES, FOLDERS], 'readwrite');
    const files = (await tx.objectStore(FILES).getAll()) as WorkspaceFile[];
    for (const file of files) {
      if (file.folderId === id) await tx.objectStore(FILES).put({ ...file, folderId: null });
    }
    await tx.objectStore(FOLDERS).delete(id);
    await tx.done;
  } else {
    memoryFolders.delete(id);
    for (const file of memory.values()) {
      if (file.folderId === id) memory.set(file.id, { ...file, folderId: null });
    }
  }
  emit();
  emitFolders();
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
  } else {
    await db.put(PREFS, { key, value });
  }
  window.dispatchEvent(new CustomEvent('yuga:prefs-changed', { detail: { key } }));
}

export const storageIsMemory = () => memoryMode;
