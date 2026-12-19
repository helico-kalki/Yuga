import { getAllPrefs, getPref, setPref } from './storage';

/** One day's activity for an app, optionally for a specific file. */
export interface UsageEntry {
  day: string;
  appId: string;
  fileId?: string;
  seconds: number;
  opens: number;
}

type UsageMap = Record<string, UsageEntry>;

/**
 * Usage is stored per device so cloud sync can merge devices without
 * double counting: each device writes only its own map, reading sums them.
 */
const PREF_PREFIX = 'usage.stats.v2.';
const LEGACY_KEY = 'usage.stats.v1';
const DEVICE_KEY = 'yuga:usage-device';
let queue: Promise<void> = Promise.resolve();

const dayKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const entryKey = (appId: string, fileId?: string) => `${appId}|${fileId ?? ''}`;

/** Stable id of this browser, used as the suffix of its usage pref key. */
function deviceId(): string {
  try {
    const stored = localStorage.getItem(DEVICE_KEY);
    if (stored) return stored;
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return 'local';
  }
}

const ownKey = () => `${PREF_PREFIX}${deviceId()}`;

/** Sum every device map (and the old single map) into one entry list. */
async function aggregateUsage(): Promise<UsageEntry[]> {
  const prefs = await getAllPrefs();
  const merged = new Map<string, UsageEntry>();
  for (const [name, value] of Object.entries(prefs)) {
    if (name !== LEGACY_KEY && !name.startsWith(PREF_PREFIX)) continue;
    if (!value || typeof value !== 'object') continue;
    for (const [key, entry] of Object.entries(value as UsageMap)) {
      if (!entry || typeof entry !== 'object') continue;
      if (typeof entry.day !== 'string' || typeof entry.appId !== 'string') continue;
      const previous = merged.get(key);
      const seconds = Number(entry.seconds) || 0;
      const opens = Number(entry.opens) || 0;
      if (previous) {
        previous.seconds = Math.round((previous.seconds + seconds) * 10) / 10;
        previous.opens += opens;
      } else {
        merged.set(key, {
          day: entry.day,
          appId: entry.appId,
          fileId: typeof entry.fileId === 'string' ? entry.fileId : undefined,
          seconds: Math.round(seconds * 10) / 10,
          opens,
        });
      }
    }
  }
  return [...merged.values()];
}

/** Increment active time and/or open count in this device's usage map. */
export function recordUsage(input: {
  appId: string;
  fileId?: string;
  seconds?: number;
  opens?: number;
}) {
  const seconds = Math.max(0, input.seconds ?? 0);
  const opens = Math.max(0, input.opens ?? 0);
  if (seconds < 0.05 && opens < 1) return;
  const day = dayKey();
  queue = queue
    .then(async () => {
      const key = ownKey();
      const map = await getPref<UsageMap>(key, {});
      const id = `${day}|${entryKey(input.appId, input.fileId)}`;
      const previous = map[id] ?? {
        day,
        appId: input.appId,
        fileId: input.fileId,
        seconds: 0,
        opens: 0,
      };
      map[id] = {
        ...previous,
        seconds: Math.round((previous.seconds + seconds) * 10) / 10,
        opens: previous.opens + opens,
      };
      await setPref(key, map);
      window.dispatchEvent(new CustomEvent('yuga:usage-changed'));
    })
    .catch(() => {
      /* usage tracking must never interrupt the workspace */
    });
}

export async function readUsageStats(): Promise<UsageEntry[]> {
  await queue;
  return aggregateUsage();
}

export async function clearUsageStats(): Promise<void> {
  queue = queue
    .then(async () => {
      const prefs = await getAllPrefs();
      const keys = Object.keys(prefs).filter(
        (name) => name === LEGACY_KEY || name.startsWith(PREF_PREFIX),
      );
      await Promise.all(keys.map((key) => setPref(key, {})));
      window.dispatchEvent(new CustomEvent('yuga:usage-changed'));
    })
    .catch(() => {
      /* ignore storage failures */
    });
}
