import { openDB } from 'idb';

/**
 * Optional on-disk workspace folder (like an Obsidian vault).
 *
 * Chrome/Edge can hand the page a real directory through the File System
 * Access API. The handle is persisted in IndexedDB; after a reload the
 * browser may ask for the permission again, which needs a user gesture.
 */

const DB_NAME = 'yuga-data-folder';
const STORE = 'handles';
const KEY = 'root';

export const DATA_FILES_DIR = 'files';
export const DATA_FOLDERS_FILE = 'folders.json';
export const DATA_PREFS_FILE = 'prefs.json';

export interface DataFolderState {
  /** File System Access API is available in this browser. */
  supported: boolean;
  /** Name of the connected folder, also when permission is still pending. */
  name: string | null;
  /** A folder is remembered but the browser needs a click to grant access. */
  needsPermission: boolean;
  /** True while a folder is actively used for reads and writes. */
  connected: boolean;
  error: string | null;
}

let root: FileSystemDirectoryHandle | null = null;
let saved: FileSystemDirectoryHandle | null = null;
let state: DataFolderState = {
  supported: typeof window !== 'undefined' && 'showDirectoryPicker' in window,
  name: null,
  needsPermission: false,
  connected: false,
  error: null,
};

const listeners = new Set<() => void>();
function update(patch: Partial<DataFolderState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export const getDataFolderState = () => state;
export function subscribeDataFolder(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The directory in use right now, or null when the app is browser-only. */
export const getDataFolder = () => root;

async function handleDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    },
  });
}

async function saveHandle(handle: FileSystemDirectoryHandle) {
  const db = await handleDb();
  await db.put(STORE, handle, KEY);
}

async function loadHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await handleDb();
    return ((await db.get(STORE, KEY)) as FileSystemDirectoryHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

async function clearHandle() {
  try {
    const db = await handleDb();
    await db.delete(STORE, KEY);
  } catch {
    /* nothing to forget */
  }
}

async function permissionOf(handle: FileSystemDirectoryHandle) {
  try {
    return (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  } catch {
    return 'prompt' as PermissionState;
  }
}

let restoring: Promise<void> | null = null;

/** Load the remembered folder once per page load (permission may be pending). */
export function restoreDataFolder(): Promise<void> {
  if (restoring) return restoring;
  restoring = (async () => {
    if (!state.supported) return;
    saved = await loadHandle();
    if (!saved) return;
    if ((await permissionOf(saved)) === 'granted') {
      root = saved;
      update({ name: saved.name, needsPermission: false, connected: true });
    } else {
      update({ name: saved.name, needsPermission: true, connected: false });
    }
  })();
  return restoring;
}

interface FolderResponse {
  handle?: FileSystemDirectoryHandle;
  granted?: boolean;
  error?: string;
}

/**
 * The desk renders apps in iframes and Chrome refuses the folder picker
 * inside one, so the request goes to the top-level window and the handle
 * comes back through postMessage.
 */
function askTopFrame(
  action: 'pick' | 'permission',
  handle?: FileSystemDirectoryHandle,
): Promise<FolderResponse | null> {
  if (window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const finish = (result: FolderResponse | null) => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer);
      resolve(result);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | { type?: string; id?: string; result?: FolderResponse | null }
        | undefined;
      if (data?.type !== 'yuga:folder-response' || data.id !== id) return;
      finish(data.result ?? null);
    };
    const timer = window.setTimeout(() => finish(null), 180_000);
    window.addEventListener('message', onMessage);
    window.parent.postMessage(
      { type: 'yuga:folder-request', id, action, handle },
      window.location.origin,
    );
  });
}

/** Pick a folder; resolving null means the user cancelled. */
export async function pickDataFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!state.supported) {
    update({ error: 'unsupported' });
    return null;
  }
  try {
    let handle: FileSystemDirectoryHandle | null = null;
    if (window.parent !== window) {
      const response = await askTopFrame('pick');
      if (!response) return null;
      if (response.error) {
        update({ error: response.error });
        return null;
      }
      handle = response.handle ?? null;
      if (!handle) return null;
    } else {
      handle = await window.showDirectoryPicker({ id: 'yuga-data', mode: 'readwrite' });
    }
    root = handle;
    saved = handle;
    await saveHandle(handle);
    update({
      name: handle.name,
      needsPermission: false,
      connected: true,
      error: null,
    });
    return handle;
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') return null;
    update({ error: cause instanceof Error ? cause.message : String(cause) });
    return null;
  }
}

/** Ask for write access again after a reload (needs a click). */
export async function reconnectDataFolder(): Promise<boolean> {
  await restoreDataFolder();
  if (!saved) return false;
  try {
    /* Permission prompts are blocked in iframes too. */
    const granted =
      window.parent !== window
        ? Boolean((await askTopFrame('permission', saved))?.granted)
        : (await saved.requestPermission?.({ mode: 'readwrite' })) === 'granted';
    if (granted) {
      root = saved;
      update({
        name: saved.name,
        needsPermission: false,
        connected: true,
        error: null,
      });
      return true;
    }
  } catch (cause) {
    update({ error: cause instanceof Error ? cause.message : String(cause) });
  }
  return false;
}

/** Stop using the folder; the caller is responsible for moving data back. */
export async function forgetDataFolder(): Promise<void> {
  root = null;
  saved = null;
  await clearHandle();
  update({ name: null, needsPermission: false, connected: false, error: null });
}

/* ------------------------------------------------------------------ *
 * Small JSON file helpers
 * ------------------------------------------------------------------ */

export async function getSubdirectory(
  dir: FileSystemDirectoryHandle,
  name: string,
  create = true,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await dir.getDirectoryHandle(name, { create });
  } catch {
    return null;
  }
}

export async function writeJsonFile(
  dir: FileSystemDirectoryHandle,
  path: string[],
  value: unknown,
): Promise<void> {
  let parent = dir;
  for (const part of path.slice(0, -1)) {
    parent = await parent.getDirectoryHandle(part, { create: true });
  }
  const name = path[path.length - 1];
  const handle = await parent.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(value, null, 2));
  await writable.close();
}

export async function readJsonFile<T>(
  dir: FileSystemDirectoryHandle,
  path: string[],
): Promise<T | null> {
  try {
    let parent = dir;
    for (const part of path.slice(0, -1)) {
      parent = await parent.getDirectoryHandle(part);
    }
    const handle = await parent.getFileHandle(path[path.length - 1]);
    const file = await handle.getFile();
    return JSON.parse(await file.text()) as T;
  } catch {
    return null;
  }
}

export async function removePath(
  dir: FileSystemDirectoryHandle,
  path: string[],
): Promise<void> {
  try {
    if (path.length === 1) {
      await dir.removeEntry(path[0]);
      return;
    }
    const parent = await dir.getDirectoryHandle(path[0]);
    await parent.removeEntry(path[1]);
  } catch {
    /* already gone */
  }
}

/** Parse every `.json` file in one subdirectory. */
export async function listJsonFiles<T>(
  dir: FileSystemDirectoryHandle,
  folder: string,
): Promise<T[]> {
  const parent = await getSubdirectory(dir, folder, false);
  if (!parent) return [];
  const rows: T[] = [];
  for await (const entry of parent.values()) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
    try {
      const file = await (entry as FileSystemFileHandle).getFile();
      rows.push(JSON.parse(await file.text()) as T);
    } catch {
      /* skip a file another program is writing */
    }
  }
  return rows;
}

/** True when the folder already looks like a Yuga data folder. */
export async function folderHasData(dir: FileSystemDirectoryHandle): Promise<boolean> {
  const files = await getSubdirectory(dir, DATA_FILES_DIR, false);
  if (files) {
    const first = await files.keys().next();
    if (!first.done) return true;
  }
  try {
    await dir.getFileHandle(DATA_FOLDERS_FILE);
    return true;
  } catch {
    return false;
  }
}
