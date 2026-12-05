import { useEffect } from 'react';

/**
 * A tiny global progress store for route changes, lazy chunks and async data.
 * Components register long-running work with useProgressTask(); the visible
 * bar never blocks and never moves backwards.
 */

export interface ProgressState {
  active: boolean;
  value: number;
}

type Listener = (state: ProgressState) => void;

const listeners = new Set<Listener>();
const counts = new Map<string, number>();

let active = false;
let value = 0;
let tickTimer: number | null = null;
let hideTimer: number | null = null;
let watchdog: number | null = null;

const snapshot = (): ProgressState => ({ active, value });

function emit() {
  const state = snapshot();
  for (const listener of listeners) listener(state);
}

export function subscribeProgress(listener: Listener) {
  listeners.add(listener);
  listener(snapshot());
  return () => {
    listeners.delete(listener);
  };
}

function tick() {
  // Ease toward 90%: fast at first, then crawl so it never looks finished
  // while work is still pending.
  const remaining = 90 - value;
  value = Math.min(90, value + Math.max(0.5, remaining * 0.09));
  emit();
}

function show() {
  if (hideTimer !== null) {
    window.clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (active && value < 100) return;
  active = true;
  value = 7;
  emit();
  if (tickTimer === null) tickTimer = window.setInterval(tick, 200);
  // Safety net: never leave the bar crawling forever if a page forgets to
  // report back (for example after a failed data load).
  if (watchdog === null) {
    watchdog = window.setTimeout(() => {
      counts.clear();
      finish();
    }, 15000);
  }
}

function finish() {
  if (tickTimer !== null) {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }
  if (watchdog !== null) {
    window.clearTimeout(watchdog);
    watchdog = null;
  }
  if (!active) return;
  value = 100;
  emit();
  hideTimer = window.setTimeout(() => {
    active = false;
    value = 0;
    emit();
    hideTimer = null;
  }, 420);
}

export function beginTask(id: string) {
  counts.set(id, (counts.get(id) ?? 0) + 1);
  show();
}

export function endTask(id: string) {
  const next = (counts.get(id) ?? 0) - 1;
  if (next > 0) counts.set(id, next);
  else counts.delete(id);
  if (counts.size === 0) finish();
}

/** Call once from the app root: starts the bar on every path change. */
export function useRouteProgress(pathname: string) {
  useEffect(() => {
    const id = 'route:' + pathname;
    beginTask(id);
    // The route mounts synchronously; keep the bar visible long enough to be
    // readable, then let the page's own load tasks take over.
    const timer = window.setTimeout(() => endTask(id), 260);
    return () => {
      window.clearTimeout(timer);
      endTask(id);
    };
  }, [pathname]);
}

/**
 * Reports async page work to the progress bar.
 * `loading` should be true while the page is fetching/preparing its data.
 */
export function useProgressTask(id: string, loading: boolean) {
  useEffect(() => {
    if (!loading) return;
    beginTask(id);
    return () => endTask(id);
  }, [id, loading]);
}
