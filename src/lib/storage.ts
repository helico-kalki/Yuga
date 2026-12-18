import { openDB, type IDBPDatabase } from 'idb';
import type { AppId } from './apps';
import { migrateLegacyFile } from './legacy';
import { uid } from './utils';
import { publishFile } from './collab';
import {
  DATA_FILES_DIR,
  DATA_FOLDERS_FILE,
  DATA_PREFS_FILE,
  folderHasData,
  forgetDataFolder,
  getDataFolder,
  listJsonFiles,
  pickDataFolder,
  readJsonFile,
  removePath,
  restoreDataFolder,
  writeJsonFile,
} from './dataFolder';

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
  /** Set while the file sits in the trash; it is hidden everywhere else. */
  trashedAt?: number;
}

export interface WorkspaceFolder {
  id: string;
  name: string;
  /** Folders without a parent live at the root of the library. */
  parentId?: string | null;
  /** Optional custom look: icon id from the file icon set and accent color. */
  icon?: string;
  iconColor?: string;
  /** Calendar folders group appointments; database folders hold a database. */
  kind?: 'calendar' | 'database';
  /** For kind 'database': the database this folder mirrors. */
  databaseId?: string;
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

/** The connected data folder, after the remembered handle was restored. */
async function activeFolder(): Promise<FileSystemDirectoryHandle | null> {
  await restoreDataFolder();
  return getDataFolder();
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

/** One local workspace change, shaped as a cloud sync record key. */
export interface WorkspaceChange {
  /** `file/<id>`, `folders` or `pref/<key>`. */
  key: string;
  kind: 'file' | 'folders' | 'pref';
  /** Local change time; cloud sync uses it as the record's updatedAt. */
  at: number;
  deleted?: boolean;
}

const changeListeners = new Set<(change: WorkspaceChange) => void>();

/** Listen to local saves; cloud sync uses this to push changes. */
export function onWorkspaceChange(cb: (change: WorkspaceChange) => void) {
  changeListeners.add(cb);
  return () => changeListeners.delete(cb);
}

function notifyChange(change: WorkspaceChange) {
  for (const cb of changeListeners) {
    try {
      cb(change);
    } catch {
      /* a listener must never break a save */
    }
  }
}

export function onFoldersChanged(cb: () => void) {
  window.addEventListener('yuga:folders-changed', cb);
  return () => window.removeEventListener('yuga:folders-changed', cb);
}

export async function listFiles(app?: AppId): Promise<WorkspaceFile[]> {
  const folder = await activeFolder();
  const files: WorkspaceFile[] = folder
    ? await listJsonFiles<WorkspaceFile>(folder, DATA_FILES_DIR)
    : await (async () => {
        const db = await open();
        return db ? await db.getAll(FILES) : [...memory.values()];
      })();
  return files
    .filter((f) => !f.trashedAt && (!app || f.app === app))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getFile<T = unknown>(id: string): Promise<WorkspaceFile<T> | undefined> {
  const folder = await activeFolder();
  if (folder) {
    return (
      (await readJsonFile<WorkspaceFile<T>>(folder, [DATA_FILES_DIR, `${id}.json`])) ?? undefined
    );
  }
  const db = await open();
  const file = db
    ? ((await db.get(FILES, id)) as WorkspaceFile<T> | undefined)
    : (memory.get(id) as WorkspaceFile<T> | undefined);
  return file;
}

export async function putFile<T = unknown>(file: WorkspaceFile<T>): Promise<void> {
  const next = { ...file, updatedAt: Date.now() };
  const folder = await activeFolder();
  if (folder) {
    await writeJsonFile(folder, [DATA_FILES_DIR, `${next.id}.json`], next);
  } else {
    const db = await open();
    if (db) await db.put(FILES, next);
    else memory.set(next.id, next);
  }
  emit();
  notifyChange({ key: `file/${next.id}`, kind: 'file', at: next.updatedAt });
  publishFile(next as WorkspaceFile);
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
  const folder = await activeFolder();
  if (folder) {
    await removePath(folder, [DATA_FILES_DIR, `${id}.json`]);
  } else {
    const db = await open();
    if (db) await db.delete(FILES, id);
    else memory.delete(id);
  }
  emit();
  notifyChange({ key: `file/${id}`, kind: 'file', at: Date.now(), deleted: true });
}

/* Trash ------------------------------------------------------------------
 * Deleting in the library moves a file to the trash instead of dropping it:
 * it keeps its folder and can be restored until the trash is emptied.
 */

async function readFile(id: string): Promise<WorkspaceFile | undefined> {
  const folder = await activeFolder();
  if (folder) {
    return (await readJsonFile<WorkspaceFile>(folder, [DATA_FILES_DIR, `${id}.json`])) ?? undefined;
  }
  const db = await open();
  return db
    ? ((await db.get(FILES, id)) as WorkspaceFile | undefined)
    : memory.get(id);
}

async function writeFile(file: WorkspaceFile): Promise<void> {
  const folder = await activeFolder();
  if (folder) {
    await writeJsonFile(folder, [DATA_FILES_DIR, `${file.id}.json`], file);
  } else {
    const db = await open();
    if (db) await db.put(FILES, file);
    else memory.set(file.id, file);
  }
  emit();
  notifyChange({ key: `file/${file.id}`, kind: 'file', at: Date.now() });
}

export async function trashFile(id: string): Promise<void> {
  const file = await readFile(id);
  if (!file || file.trashedAt) return;
  await writeFile({ ...file, trashedAt: Date.now() });
}

export async function restoreFile(id: string): Promise<void> {
  const file = await readFile(id);
  if (!file?.trashedAt) return;
  const { trashedAt: _trashed, ...rest } = file;
  /* The folder may have been deleted in the meantime: fall back to the root. */
  if (rest.folderId) {
    const db = await open();
    const folder = db ? await db.get(FOLDERS, rest.folderId) : memoryFolders.get(rest.folderId);
    if (!folder) delete rest.folderId;
  }
  await writeFile({ ...rest, updatedAt: Date.now() });
}

export async function listTrash(): Promise<WorkspaceFile[]> {
  const folder = await activeFolder();
  const files: WorkspaceFile[] = folder
    ? await listJsonFiles<WorkspaceFile>(folder, DATA_FILES_DIR)
    : await (async () => {
        const db = await open();
        return db ? await db.getAll(FILES) : [...memory.values()];
      })();
  return files
    .filter((file) => Boolean(file.trashedAt))
    .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
}

/** Remove everything in the trash for good. */
export async function emptyTrash(): Promise<void> {
  const trash = await listTrash();
  await Promise.all(trash.map((file) => deleteFile(file.id)));
}

/** Rename a file without treating the rename as a document edit. */
export async function renameFile(id: string, name: string): Promise<void> {
  const folder = await activeFolder();
  if (folder) {
    const file = await readJsonFile<WorkspaceFile>(folder, [DATA_FILES_DIR, `${id}.json`]);
    if (!file) return;
    await writeJsonFile(folder, [DATA_FILES_DIR, `${id}.json`], { ...file, name });
    emit();
    return;
  }
  const db = await open();
  const file = db
    ? ((await db.get(FILES, id)) as WorkspaceFile | undefined)
    : memory.get(id);
  if (!file) return;
  const next = { ...file, name };
  if (db) await db.put(FILES, next);
  else memory.set(id, next);
  emit();
  notifyChange({ key: `file/${id}`, kind: 'file', at: Date.now() });
}

/** Patch presentation metadata without bumping the file's modified time. */
export async function updateFileMeta(
  id: string,
  patch: Record<string, unknown | null>,
): Promise<void> {
  const apply = (file: WorkspaceFile) => {
    const meta = { ...file.meta };
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) delete meta[key];
      else meta[key] = value;
    }
    return { ...file, meta };
  };
  const folder = await activeFolder();
  if (folder) {
    const file = await readJsonFile<WorkspaceFile>(folder, [DATA_FILES_DIR, `${id}.json`]);
    if (!file) return;
    await writeJsonFile(folder, [DATA_FILES_DIR, `${id}.json`], apply(file));
    emit();
    return;
  }
  const db = await open();
  const file = db
    ? ((await db.get(FILES, id)) as WorkspaceFile | undefined)
    : memory.get(id);
  if (!file) return;
  const next = apply(file);
  if (db) await db.put(FILES, next);
  else memory.set(id, next);
  emit();
  notifyChange({ key: `file/${id}`, kind: 'file', at: Date.now() });
}

async function readFolders(): Promise<WorkspaceFolder[]> {
  const folder = await activeFolder();
  if (folder) {
    return (await readJsonFile<WorkspaceFolder[]>(folder, [DATA_FOLDERS_FILE])) ?? [];
  }
  const db = await open();
  return db ? await db.getAll(FOLDERS) : [...memoryFolders.values()];
}

async function writeFolders(folders: WorkspaceFolder[], notify = true): Promise<void> {
  const folder = await activeFolder();
  if (folder) {
    await writeJsonFile(folder, [DATA_FOLDERS_FILE], folders);
  } else {
    const db = await open();
    if (db) {
      const tx = db.transaction(FOLDERS, 'readwrite');
      await tx.store.clear();
      for (const item of folders) await tx.store.put(item);
      await tx.done;
    } else {
      memoryFolders.clear();
      for (const item of folders) memoryFolders.set(item.id, item);
    }
  }
  if (notify) notifyChange({ key: 'folders', kind: 'folders', at: Date.now() });
}

async function readAllFiles(): Promise<WorkspaceFile[]> {
  const folder = await activeFolder();
  if (folder) return listJsonFiles<WorkspaceFile>(folder, DATA_FILES_DIR);
  const db = await open();
  return db ? await db.getAll(FILES) : [...memory.values()];
}

export async function listFolders(): Promise<WorkspaceFolder[]> {
  const folders = await readFolders();
  return folders.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export async function createFolder(
  name: string,
  parentId: string | null = null,
  extra: Partial<Pick<WorkspaceFolder, 'icon' | 'iconColor' | 'kind' | 'databaseId'>> = {},
): Promise<WorkspaceFolder> {
  const now = Date.now();
  const folder: WorkspaceFolder = {
    id: uid('fold_'),
    name,
    parentId,
    ...extra,
    createdAt: now,
    updatedAt: now,
  };
  const folders = await readFolders();
  await writeFolders([...folders, folder]);
  emitFolders();
  return folder;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const folders = await readFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return;
  await writeFolders(
    folders.map((item) => (item.id === id ? { ...item, name, updatedAt: Date.now() } : item)),
  );
  emitFolders();
}

/** Re-parent a folder without treating it as a rename. */
export async function moveFolder(id: string, parentId: string | null): Promise<void> {
  const folders = await readFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder || (folder.parentId ?? null) === parentId) return;
  await writeFolders(
    folders.map((item) => (item.id === id ? { ...item, parentId } : item)),
  );
  emitFolders();
}

/** Patch a folder's look without bumping its modified time. */
export async function updateFolderMeta(
  id: string,
  patch: { icon?: string | null; iconColor?: string | null },
): Promise<void> {
  const folders = await readFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return;
  const next: WorkspaceFolder = { ...folder };
  for (const [key, value] of Object.entries(patch) as [
    'icon' | 'iconColor',
    string | null,
  ][]) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  await writeFolders(folders.map((item) => (item.id === id ? next : item)));
  emitFolders();
}

export async function deleteFolder(id: string): Promise<void> {
  const folders = await readFolders();
  const target = folders.find((item) => item.id === id);
  if (!target) return;
  const parentId = target.parentId ?? null;
  const files = await readAllFiles();
  for (const file of files) {
    if (file.folderId === id) await writeFile({ ...file, folderId: parentId });
  }
  await writeFolders(
    folders
      .filter((folder) => folder.id !== id)
      .map((folder) => (folder.parentId === id ? { ...folder, parentId } : folder)),
  );
  emit();
  emitFolders();
}

async function readPrefs(): Promise<Record<string, unknown>> {
  const folder = await activeFolder();
  if (folder) {
    return (await readJsonFile<Record<string, unknown>>(folder, [DATA_PREFS_FILE])) ?? {};
  }
  const db = await open();
  if (!db) {
    const rows: Record<string, unknown> = {};
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const storageKey = localStorage.key(index);
        if (!storageKey?.startsWith('yuga:pref:')) continue;
        const raw = localStorage.getItem(storageKey);
        if (raw) rows[storageKey.slice('yuga:pref:'.length)] = JSON.parse(raw);
      }
    } catch {
      /* ignore malformed legacy prefs */
    }
    return rows;
  }
  const rows: Record<string, unknown> = {};
  for (const row of (await db.getAll(PREFS)) as { key: string; value: unknown }[]) {
    rows[row.key] = row.value;
  }
  return rows;
}

async function writePrefs(prefs: Record<string, unknown>): Promise<void> {
  const folder = await activeFolder();
  if (folder) {
    await writeJsonFile(folder, [DATA_PREFS_FILE], prefs);
    return;
  }
  const db = await open();
  if (!db) {
    for (const [key, value] of Object.entries(prefs)) {
      localStorage.setItem('yuga:pref:' + key, JSON.stringify(value));
    }
    return;
  }
  const tx = db.transaction(PREFS, 'readwrite');
  await tx.store.clear();
  for (const [key, value] of Object.entries(prefs)) await tx.store.put({ key, value });
  await tx.done;
}

export async function getPref<T = unknown>(key: string, fallback: T): Promise<T> {
  const prefs = await readPrefs();
  return key in prefs ? (prefs[key] as T) : fallback;
}

export async function setPref<T = unknown>(key: string, value: T): Promise<void> {
  const prefs = await readPrefs();
  await writePrefs({ ...prefs, [key]: value });
  notifyChange({ key: `pref/${key}`, kind: 'pref', at: Date.now() });
  window.dispatchEvent(new CustomEvent('yuga:prefs-changed', { detail: { key } }));
  try {
    const channel = new BroadcastChannel('yuga:prefs-changed');
    channel.postMessage({ key });
    channel.close();
  } catch {
    /* older browsers keep the same-document event */
  }
}

/* ------------------------------------------------------------------ *
 * On-disk data folder (File System Access API)
 *
 * The folder becomes the source of truth:
 *   files/<id>.json   one JSON file per workspace file
 *   folders.json      library folders
 *   prefs.json        workspace preferences (tasks, events, mail, …)
 * Connecting an empty folder writes the current browser data into it;
 * connecting an existing Yuga folder imports it.
 * ------------------------------------------------------------------ */

async function seedFolder(dir: FileSystemDirectoryHandle): Promise<void> {
  const db = await open();
  const files: WorkspaceFile[] = db ? await db.getAll(FILES) : [...memory.values()];
  for (const file of files) {
    await writeJsonFile(dir, [DATA_FILES_DIR, `${file.id}.json`], file);
  }
  const folders: WorkspaceFolder[] = db ? await db.getAll(FOLDERS) : [...memoryFolders.values()];
  await writeJsonFile(dir, [DATA_FOLDERS_FILE], folders);
  /* Read prefs from their original place: the folder is already active here. */
  const prefs: Record<string, unknown> = {};
  if (db) {
    for (const row of (await db.getAll(PREFS)) as { key: string; value: unknown }[]) {
      prefs[row.key] = row.value;
    }
  } else {
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const storageKey = localStorage.key(index);
        if (!storageKey?.startsWith('yuga:pref:')) continue;
        const raw = localStorage.getItem(storageKey);
        if (raw) prefs[storageKey.slice('yuga:pref:'.length)] = JSON.parse(raw);
      }
    } catch {
      /* seed what we can */
    }
  }
  await writeJsonFile(dir, [DATA_PREFS_FILE], prefs);
}

async function importFolderIntoLocal(dir: FileSystemDirectoryHandle): Promise<void> {
  const files = await listJsonFiles<WorkspaceFile>(dir, DATA_FILES_DIR);
  const folders = (await readJsonFile<WorkspaceFolder[]>(dir, [DATA_FOLDERS_FILE])) ?? [];
  const prefs = (await readJsonFile<Record<string, unknown>>(dir, [DATA_PREFS_FILE])) ?? {};
  const db = await open();
  if (db) {
    const tx = db.transaction([FILES, FOLDERS, PREFS], 'readwrite');
    await tx.objectStore(FILES).clear();
    await tx.objectStore(FOLDERS).clear();
    await tx.objectStore(PREFS).clear();
    for (const file of files) await tx.objectStore(FILES).put(file);
    for (const folder of folders) await tx.objectStore(FOLDERS).put(folder);
    for (const [key, value] of Object.entries(prefs)) {
      await tx.objectStore(PREFS).put({ key, value });
    }
    await tx.done;
  } else {
    memory.clear();
    memoryFolders.clear();
    for (const file of files) memory.set(file.id, file);
    for (const folder of folders) memoryFolders.set(folder.id, folder);
    for (const [key, value] of Object.entries(prefs)) {
      localStorage.setItem('yuga:pref:' + key, JSON.stringify(value));
    }
  }
}

function announceWorkspaceChange() {
  emit();
  emitFolders();
  window.dispatchEvent(new CustomEvent('yuga:prefs-changed', { detail: {} }));
}

/**
 * Ask the user for a folder and use it from now on. Resolves null when the
 * picker was cancelled. Returns whether existing folder data was imported or
 * the current workspace was written into the folder.
 */
/** Mirror one connected data folder into another ("change folder"). */
async function copyFolderInto(
  source: FileSystemDirectoryHandle,
  target: FileSystemDirectoryHandle,
): Promise<void> {
  const files = await listJsonFiles<WorkspaceFile>(source, DATA_FILES_DIR);
  for (const file of files) {
    await writeJsonFile(target, [DATA_FILES_DIR, `${file.id}.json`], file);
  }
  const folders =
    (await readJsonFile<WorkspaceFolder[]>(source, [DATA_FOLDERS_FILE])) ?? [];
  await writeJsonFile(target, [DATA_FOLDERS_FILE], folders);
  const prefs =
    (await readJsonFile<Record<string, unknown>>(source, [DATA_PREFS_FILE])) ?? {};
  await writeJsonFile(target, [DATA_PREFS_FILE], prefs);
}

export async function connectDataFolder(): Promise<'seeded' | 'imported' | null> {
  /* Switching folders copies the current one, not the stale browser copy. */
  const previous = getDataFolder();
  const dir = await pickDataFolder();
  if (!dir) return null;
  const imported = await folderHasData(dir);
  if (!imported) {
    if (previous) await copyFolderInto(previous, dir);
    else await seedFolder(dir);
  }
  announceWorkspaceChange();
  return imported ? 'imported' : 'seeded';
}

/** Copy the folder's contents back into the browser, then stop using it. */
export async function disconnectDataFolder(): Promise<void> {
  const dir = getDataFolder();
  if (dir) await importFolderIntoLocal(dir);
  await forgetDataFolder();
  announceWorkspaceChange();
}

export const storageIsMemory = () => memoryMode;

/* Cloud sync helpers ----------------------------------------------------
 * Raw reads and writes for the D1 cloud sync. Remote changes land here
 * without bumping updatedAt and without notifying cloud sync again.
 */

/** Every file, including files in the trash. */
export async function listFilesForSync(): Promise<WorkspaceFile[]> {
  return readAllFiles();
}

export async function getFileForSync(id: string): Promise<WorkspaceFile | undefined> {
  return readFile(id);
}

export async function readFoldersForSync(): Promise<WorkspaceFolder[]> {
  return readFolders();
}

export async function getAllPrefs(): Promise<Record<string, unknown>> {
  return readPrefs();
}

/** Write a file from the cloud with its stored updatedAt unchanged. */
export async function applyRemoteFile(file: WorkspaceFile): Promise<void> {
  const folder = await activeFolder();
  if (folder) {
    await writeJsonFile(folder, [DATA_FILES_DIR, `${file.id}.json`], file);
  } else {
    const db = await open();
    if (db) await db.put(FILES, file);
    else memory.set(file.id, file);
  }
  emit();
}

/** Remove a file because another device deleted it. */
export async function applyRemoteFileDelete(id: string): Promise<void> {
  const folder = await activeFolder();
  if (folder) {
    await removePath(folder, [DATA_FILES_DIR, `${id}.json`]);
  } else {
    const db = await open();
    if (db) await db.delete(FILES, id);
    else memory.delete(id);
  }
  emit();
}

export async function applyRemoteFolders(folders: WorkspaceFolder[]): Promise<void> {
  await writeFolders(folders, false);
  emitFolders();
}

/** Set (or with null delete) one preference from the cloud. */
export async function applyRemotePref(key: string, value: unknown | null): Promise<void> {
  const prefs = await readPrefs();
  if (value === null) delete prefs[key];
  else prefs[key] = value;
  await writePrefs(prefs);
  window.dispatchEvent(new CustomEvent('yuga:prefs-changed', { detail: { key } }));
  try {
    const channel = new BroadcastChannel('yuga:prefs-changed');
    channel.postMessage({ key });
    channel.close();
  } catch {
    /* older browsers keep the same-document event */
  }
}
