import { getPref, setPref } from './storage';

/** A tab that was closed on the desk and can be opened again. */
export interface ClosedTab {
  path: string;
  title?: string;
  closedAt: number;
}

export const TAB_HISTORY_KEY = 'yuga:tab-history';
const LIMIT = 20;

const normalize = (raw: unknown): ClosedTab[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: ClosedTab[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Partial<ClosedTab>;
    if (typeof row.path !== 'string' || !row.path.startsWith('/')) continue;
    if (seen.has(row.path)) continue;
    seen.add(row.path);
    list.push({
      path: row.path,
      title: typeof row.title === 'string' && row.title ? row.title : undefined,
      closedAt:
        typeof row.closedAt === 'number' && Number.isFinite(row.closedAt)
          ? row.closedAt
          : Date.now(),
    });
  }
  return list.slice(0, LIMIT);
};

export async function getClosedTabs(): Promise<ClosedTab[]> {
  return normalize(await getPref<unknown>(TAB_HISTORY_KEY, []));
}

/** Newest first; reopening or closing the same path keeps one entry. */
export async function rememberClosedTab(path: string, title?: string): Promise<void> {
  if (!path.startsWith('/')) return;
  const current = await getClosedTabs();
  const next = [
    { path, title, closedAt: Date.now() },
    ...current.filter((entry) => entry.path !== path),
  ].slice(0, LIMIT);
  await setPref(TAB_HISTORY_KEY, next);
}

export async function forgetClosedTab(path: string): Promise<void> {
  const current = await getClosedTabs();
  await setPref(
    TAB_HISTORY_KEY,
    current.filter((entry) => entry.path !== path),
  );
}

export async function clearClosedTabs(): Promise<void> {
  await setPref(TAB_HISTORY_KEY, []);
}
