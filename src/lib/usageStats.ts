import { getPref, setPref } from './storage';

/** One day's activity for an app, optionally for a specific file. */
export interface UsageEntry {
  day: string;
  appId: string;
  fileId?: string;
  seconds: number;
  opens: number;
}

type UsageMap = Record<string, UsageEntry>;

const PREF_KEY = 'usage.stats.v1';
let queue: Promise<void> = Promise.resolve();

const dayKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const entryKey = (appId: string, fileId?: string) => `${appId}|${fileId ?? ''}`;

/** Increment active time and/or open count in the local preferences store. */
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
      const map = await getPref<UsageMap>(PREF_KEY, {});
      const key = `${day}|${entryKey(input.appId, input.fileId)}`;
      const previous = map[key] ?? {
        day,
        appId: input.appId,
        fileId: input.fileId,
        seconds: 0,
        opens: 0,
      };
      map[key] = {
        ...previous,
        seconds: Math.round((previous.seconds + seconds) * 10) / 10,
        opens: previous.opens + opens,
      };
      await setPref(PREF_KEY, map);
      window.dispatchEvent(new CustomEvent('yuga:usage-changed'));
    })
    .catch(() => {
      /* usage tracking must never interrupt the workspace */
    });
}

export async function readUsageStats(): Promise<UsageEntry[]> {
  await queue;
  const map = await getPref<UsageMap>(PREF_KEY, {});
  return Object.values(map);
}

export async function clearUsageStats(): Promise<void> {
  queue = queue
    .then(async () => {
      await setPref(PREF_KEY, {});
      window.dispatchEvent(new CustomEvent('yuga:usage-changed'));
    })
    .catch(() => {
      /* ignore storage failures */
    });
}
