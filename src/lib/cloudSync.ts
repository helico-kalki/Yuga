import { useSyncExternalStore } from 'react';
import {
  applyRemoteFile,
  applyRemoteFileDelete,
  applyRemoteFolders,
  applyRemotePref,
  getAllPrefs,
  getFileForSync,
  listFilesForSync,
  onWorkspaceChange,
  readFoldersForSync,
  type WorkspaceChange,
  type WorkspaceFile,
  type WorkspaceFolder,
} from './storage';

/**
 * Cloud sync for the workspace, backed by Cloudflare D1 through the Worker
 * (`/api/cloud/*`). Records: `file/<id>`, `folders` and `pref/<key>`. The
 * server shards them across up to 10 D1 databases (500 MB each).
 *
 * Conflicts resolve last-write-wins by record timestamp. Local deletes become
 * tombstones, so other devices remove the file too.
 */

export interface CloudShardStatus {
  index: number;
  records: number;
  bytes: number;
  maxBytes: number;
}

export interface CloudStatus {
  configured: boolean;
  shardCount: number;
  maxShardBytes: number;
  totalBytes: number;
  totalBytesMax: number;
  shards: CloudShardStatus[];
}

export interface CloudSyncState {
  enabled: boolean;
  busy: boolean;
  lastSyncAt: number | null;
  error: string | null;
  usage: CloudStatus | null;
}

interface RemoteMeta {
  key: string;
  kind: string;
  updatedAt: number;
  size: number;
  deleted: boolean;
  deletedAt: number | null;
  shard: number;
}

interface LocalRecord {
  key: string;
  kind: 'file' | 'folders' | 'pref';
  ts: number;
  value: string;
}

interface SyncIndex {
  /** Last known timestamp per record key, including pending local changes. */
  ts: Record<string, number>;
  /** Local deletes that still need a remote tombstone. */
  deletes: Record<string, number>;
}

const META_KEY = 'yuga:cloud-sync';
const INDEX_KEY = 'yuga:cloud-sync-index';
const FLUSH_DELAY_MS = 2500;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: sync still works for this session */
  }
}

const loadIndex = (): SyncIndex => {
  const index = readJson<Partial<SyncIndex>>(INDEX_KEY, {});
  return {
    ts: { ...(index.ts ?? {}) },
    deletes: { ...(index.deletes ?? {}) },
  };
};

const saveIndex = (index: SyncIndex) => writeJson(INDEX_KEY, index);

function loadMeta(): { enabled: boolean; lastSyncAt: number | null } {
  const meta = readJson<{ enabled?: boolean; lastSyncAt?: number }>(META_KEY, {});
  return { enabled: Boolean(meta.enabled), lastSyncAt: meta.lastSyncAt ?? null };
}

let state: CloudSyncState = {
  ...loadMeta(),
  busy: false,
  error: null,
  usage: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setState(patch: Partial<CloudSyncState>) {
  state = { ...state, ...patch };
  writeJson(META_KEY, { enabled: state.enabled, lastSyncAt: state.lastSyncAt });
  emit();
}

export function getCloudSyncState(): CloudSyncState {
  return state;
}

export function subscribeCloudSync(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCloudSyncState(): CloudSyncState {
  return useSyncExternalStore(subscribeCloudSync, getCloudSyncState, getCloudSyncState);
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = init?.body ? { 'content-type': 'application/json' } : undefined;
  const response = await fetch(`/api/cloud${path}`, { ...init, headers });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      /* keep the status text */
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

const recordPath = (key: string) => `/records/${encodeURIComponent(key)}`;

async function pushRecord(record: LocalRecord, index: SyncIndex, immediate = false): Promise<void> {
  const updatedAt = record.ts || Date.now();
  await api(recordPath(record.key), {
    method: 'PUT',
    body: JSON.stringify({ kind: record.kind, updatedAt, value: record.value }),
  });
  index.ts[record.key] = updatedAt;
  delete index.deletes[record.key];
  if (immediate) saveIndex(index);
}

async function deleteRemote(key: string, index: SyncIndex): Promise<void> {
  await api(recordPath(key), { method: 'DELETE' });
  delete index.ts[key];
  delete index.deletes[key];
}

async function fetchRemoteValue(key: string): Promise<string | null> {
  const response = await fetch(`/api/cloud${recordPath(key)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = (await response.json()) as { value?: string | null; deleted?: boolean };
  if (body.deleted || typeof body.value !== 'string') return null;
  return body.value;
}

/* Local workspace <-> sync records -------------------------------------- */

async function buildFileRecord(file: WorkspaceFile, index: SyncIndex): Promise<LocalRecord> {
  const key = `file/${file.id}`;
  return {
    key,
    kind: 'file',
    ts: Math.max(file.updatedAt || 0, index.ts[key] ?? 0),
    value: JSON.stringify(file),
  };
}

function folderTimestamp(folders: WorkspaceFolder[], index: SyncIndex): number {
  const newest = folders.reduce((max, folder) => Math.max(max, folder.updatedAt || 0), 0);
  return Math.max(index.ts.folders ?? 0, newest);
}

async function readLocalRecords(index: SyncIndex): Promise<Map<string, LocalRecord>> {
  const records = new Map<string, LocalRecord>();
  const files = await listFilesForSync();
  for (const file of files) {
    const record = await buildFileRecord(file, index);
    records.set(record.key, record);
  }
  const folders = await readFoldersForSync();
  if (folders.length || index.ts.folders) {
    records.set('folders', {
      key: 'folders',
      kind: 'folders',
      ts: folderTimestamp(folders, index),
      value: JSON.stringify(folders),
    });
  }
  const prefs = await getAllPrefs();
  for (const [name, value] of Object.entries(prefs)) {
    if (value === undefined) continue;
    const key = `pref/${name}`;
    records.set(key, {
      key,
      kind: 'pref',
      ts: index.ts[key] ?? 0,
      value: JSON.stringify(value),
    });
  }
  return records;
}

async function readLocalRecord(key: string, index: SyncIndex): Promise<LocalRecord | null> {
  if (key.startsWith('file/')) {
    const id = key.slice('file/'.length);
    const file = await getFileForSync(id);
    return file ? buildFileRecord(file, index) : null;
  }
  if (key === 'folders') {
    const folders = await readFoldersForSync();
    return {
      key,
      kind: 'folders',
      ts: folderTimestamp(folders, index) || Date.now(),
      value: JSON.stringify(folders),
    };
  }
  if (key.startsWith('pref/')) {
    const name = key.slice('pref/'.length);
    const prefs = await getAllPrefs();
    if (!(name in prefs)) return null;
    return {
      key,
      kind: 'pref',
      ts: index.ts[key] ?? Date.now(),
      value: JSON.stringify(prefs[name]),
    };
  }
  return null;
}

async function removeLocal(key: string): Promise<void> {
  if (key.startsWith('file/')) {
    await applyRemoteFileDelete(key.slice('file/'.length));
    return;
  }
  if (key === 'folders') {
    await applyRemoteFolders([]);
    return;
  }
  if (key.startsWith('pref/')) {
    await applyRemotePref(key.slice('pref/'.length), null);
  }
}

async function pullRemote(key: string, meta: RemoteMeta, index: SyncIndex): Promise<void> {
  const value = await fetchRemoteValue(key);
  if (value === null) {
    index.ts[key] = meta.updatedAt;
    return;
  }
  if (key.startsWith('file/')) {
    const file = JSON.parse(value) as WorkspaceFile;
    if (!file || typeof file.id !== 'string') return;
    await applyRemoteFile(file);
  } else if (key === 'folders') {
    const folders = JSON.parse(value) as WorkspaceFolder[];
    if (!Array.isArray(folders)) return;
    await applyRemoteFolders(folders);
  } else if (key.startsWith('pref/')) {
    const name = key.slice('pref/'.length);
    const prefValue = JSON.parse(value) as unknown;
    await applyRemotePref(name, prefValue);
  } else {
    return;
  }
  index.ts[key] = meta.updatedAt;
}

/* Full two-way sync ------------------------------------------------------ */

let running: Promise<void> | null = null;

async function runExclusive(task: () => Promise<void>): Promise<void> {
  if (running) {
    await running;
    return;
  }
  running = (async () => {
    try {
      await task();
    } finally {
      running = null;
    }
  })();
  await running;
}

async function doFullSync(): Promise<void> {
  setState({ busy: true, error: null });
  try {
    const status = await api<CloudStatus>('/status');
    if (!status.configured) {
      setState({
        busy: false,
        usage: status,
        error: 'Cloud storage is not configured on the server.',
      });
      return;
    }
    const list = await api<{ configured: boolean; records: RemoteMeta[] }>('/records');
    const remote = new Map(list.records.map((record) => [record.key, record]));
    const index = loadIndex();
    const local = await readLocalRecords(index);
    const keys = new Set<string>([...local.keys(), ...remote.keys()]);

    for (const key of keys) {
      const record = local.get(key);
      const meta = remote.get(key);
      const pendingDelete = index.deletes[key];

      if (!record) {
        if (pendingDelete) {
          if (meta?.deleted && (meta.deletedAt ?? 0) >= pendingDelete) {
            delete index.deletes[key];
          } else {
            await deleteRemote(key, index);
          }
          continue;
        }
        if (!meta || meta.deleted) continue;
        await pullRemote(key, meta, index);
        continue;
      }

      if (meta?.deleted) {
        if (record.ts > (meta.deletedAt ?? 0)) await pushRecord(record, index, true);
        else {
          await removeLocal(key);
          delete index.ts[key];
        }
        continue;
      }
      if (!meta) {
        await pushRecord(record, index, true);
        continue;
      }
      if (record.ts > meta.updatedAt) await pushRecord(record, index, true);
      else if (meta.updatedAt > record.ts) await pullRemote(key, meta, index);
    }
    saveIndex(index);
    const fresh = await api<CloudStatus>('/status');
    setState({ busy: false, lastSyncAt: Date.now(), usage: fresh, error: null });
  } catch (error) {
    setState({ busy: false, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Two-way sync of every workspace record. Resolves true on success. */
export async function syncNow(): Promise<boolean> {
  if (!state.enabled) return false;
  await runExclusive(doFullSync);
  return state.error === null;
}

/* Incremental push after local changes ----------------------------------- */

const dirty = new Set<string>();
let flushTimer: number | null = null;

function scheduleFlush(delay = FLUSH_DELAY_MS) {
  if (flushTimer !== null) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushDirty();
  }, delay);
}

async function flushDirty(): Promise<void> {
  if (!state.enabled) {
    dirty.clear();
    return;
  }
  if (running) {
    scheduleFlush(1000);
    return;
  }
  const keys = [...dirty];
  dirty.clear();
  if (!keys.length) return;
  await runExclusive(async () => {
    setState({ busy: true, error: null });
    try {
      const index = loadIndex();
      for (const key of keys) {
        const pendingDelete = index.deletes[key];
        if (pendingDelete) {
          await deleteRemote(key, index);
          continue;
        }
        const record = await readLocalRecord(key, index);
        if (record) await pushRecord(record, index, true);
        else {
          index.deletes[key] = Date.now();
          await deleteRemote(key, index);
        }
      }
      saveIndex(index);
      const usage = await api<CloudStatus>('/status');
      setState({ busy: false, lastSyncAt: Date.now(), usage, error: null });
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : String(error) });
    }
  });
}

function handleLocalChange(change: WorkspaceChange) {
  const index = loadIndex();
  if (change.deleted) {
    index.deletes[change.key] = change.at;
    delete index.ts[change.key];
  } else {
    index.ts[change.key] = change.at;
    delete index.deletes[change.key];
  }
  saveIndex(index);
  if (!state.enabled) return;
  dirty.add(change.key);
  scheduleFlush();
}

onWorkspaceChange(handleLocalChange);

/* Public controls -------------------------------------------------------- */

/** Turn cloud sync on or off. Enabling verifies the server and syncs once. */
export async function setCloudSyncEnabled(enabled: boolean): Promise<boolean> {
  if (!enabled) {
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    dirty.clear();
    setState({ enabled: false, error: null });
    return true;
  }
  try {
    const status = await api<CloudStatus>('/status');
    if (!status.configured) {
      setState({
        enabled: false,
        usage: status,
        error: 'Cloud storage is not configured on the server.',
      });
      return false;
    }
    setState({ enabled: true, error: null, usage: status });
    await syncNow();
    return state.error === null;
  } catch (error) {
    setState({
      enabled: false,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** Refresh usage numbers for the settings card. */
export async function refreshCloudStatus(): Promise<CloudStatus | null> {
  try {
    const status = await api<CloudStatus>('/status');
    setState({ usage: status, error: null });
    return status;
  } catch (error) {
    /* A 404 from the local Rust server is expected; report only when sync is on. */
    if (state.enabled) {
      setState({ error: error instanceof Error ? error.message : String(error) });
    }
    return null;
  }
}

let initialized = false;

/** Start a sync on app load when sync is already enabled. */
export function initCloudSync() {
  if (initialized) return;
  initialized = true;
  if (state.enabled) {
    window.setTimeout(() => {
      void syncNow();
    }, 1500);
  }
}
