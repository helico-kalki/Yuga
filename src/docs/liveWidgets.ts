import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { WidgetElement, WidgetKind } from './types';

/**
 * Shared runtime for live widgets (timer, interval timer, stopwatch,
 * metronome, audio, video).
 *
 * The canvas copy and the picture-in-picture copy render the same state, so
 * only one of them drives the clock. The canvas copy drives; the picture-in-
 * picture copy is passive.
 */

const states = new Map<string, unknown>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeLive(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Write a value without subscribing (media time, for example). */
export function setLiveState<T>(key: string, value: T) {
  if (Object.is(states.get(key), value)) return;
  states.set(key, value);
  emit();
}

/** A piece of widget runtime state that the canvas copy and the PIP copy share. */
export function useLiveState<T>(
  key: string,
  init: () => T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback((listener: () => void) => subscribeLive(listener), []);
  const get = useCallback(() => {
    if (!states.has(key)) states.set(key, init());
    return states.get(key) as T;
    // `init` is only used for the first value of this key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const value = useSyncExternalStore(subscribe, get);
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = states.has(key) ? (states.get(key) as T) : init();
      const value = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
      if (Object.is(value, prev)) return;
      states.set(key, value);
      emit();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [key],
  );
  return [value, set];
}

/* ------------------------------------------------------------------ */
/* Registry of running widgets                                        */
/* ------------------------------------------------------------------ */

export type LiveEntry = {
  id: string;
  el: WidgetElement;
  running: boolean;
  node?: HTMLElement;
};

const entries = new Map<string, LiveEntry>();
const nodes = new Map<string, HTMLElement>();
const refs = new Map<string, number>();

export function registerLiveNode(id: string, node: HTMLElement | null) {
  if (!node) {
    if (nodes.delete(id)) emit();
    return;
  }
  nodes.set(id, node);
  const entry = entries.get(id);
  if (entry && entry.node !== node) {
    entry.node = node;
    emit();
  }
}

export function liveEntries(): LiveEntry[] {
  const list: LiveEntry[] = [];
  for (const entry of entries.values()) {
    const node = nodes.get(entry.id);
    if (!node) continue;
    list.push(entry.node === node ? entry : { ...entry, node });
  }
  return list;
}

/** Is this widget on screen right now? */
export function isEntryVisible(entry: LiveEntry): boolean {
  const node = entry.node;
  if (!node || !node.isConnected) return false;
  const rect = node.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return false;
  return (
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
}

/* ------------------------------------------------------------------ */
/* Running windows                                                    */
/* ------------------------------------------------------------------ */

/**
 * A running window is a small floating card for a widget that keeps running.
 *
 * The card is not a copy of the widget. It stores times instead of values, so
 * every page can show the same clock without running the widget itself.
 * The cards share one localStorage record, so a card shows up on every page
 * of the session, also in another desk frame.
 */
export type LiveWindowFields = {
  kind: WidgetKind;
  label: string;
  accent: string;
  status: 'running' | 'ringing';
  /** Epoch ms when a countdown reaches zero. */
  endsAt?: number;
  /** Full length of a countdown, for the progress bar. */
  totalMs?: number;
  /** Epoch ms when a stopwatch, metronome or player started. */
  startedAt?: number;
  /** Fixed text, for values that do not move in time. */
  text?: string;
  sub?: string;
  bpm?: number;
  beats?: number;
  beat?: number;
  meter?: string;
  /** Media length in seconds. */
  duration?: number;
  media?: 'audio' | 'video';
  /** Media source, so the card can show a video picture. */
  src?: string;
};

export type LiveWindow = LiveWindowFields & {
  id: string;
  /** Page that holds the widget, for the jump back. */
  path: string | null;
  updatedAt: number;
};

const WINDOWS_KEY = 'yuga:live:windows';
const HIDDEN_KEY = 'yuga:live:hidden';
const POS_KEY = 'yuga:live:pos';
/** A card without news for this long belonged to a page that is gone. */
const STALE_MS = 5 * 60 * 1000;

function parse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode and a full disk both just keep the cards in memory */
  }
}

/**
 * A video copy in a card may be a data URL of many megabytes. Keep a short
 * address in the saved record, and let the frames pass the full source
 * between themselves instead.
 */
const MAX_SRC = 120000;
const smallSrc = (src: string | undefined) =>
  src && src.startsWith('data:') && src.length > MAX_SRC ? undefined : src;

function savedWindows() {
  const out: Record<string, LiveWindow> = {};
  for (const [id, item] of Object.entries(windows)) {
    out[id] = item.src ? { ...item, src: smallSrc(item.src) } : item;
  }
  return out;
}

/* Same origin frames (the desk) and other tabs get the full card, also the
   media source. A storage record alone is cut down on purpose. */
const channel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('yuga:live:windows') : null;
channel?.addEventListener('message', (event) => {
  const message = event.data as { id?: string; win?: LiveWindow | null } | null;
  if (!message?.id) return;
  if (message.win) windows[message.id] = message.win;
  else delete windows[message.id];
  emit();
});

const broadcast = (id: string, win: LiveWindow | null) => {
  try {
    channel?.postMessage({ id, win });
  } catch {
    /* a card with a locked source just stays in this frame */
  }
};

function loadWindows(): Record<string, LiveWindow> {
  const saved = parse<Record<string, LiveWindow>>(localStorage.getItem(WINDOWS_KEY), {});
  const now = Date.now();
  const next: Record<string, LiveWindow> = {};
  for (const [id, item] of Object.entries(saved)) {
    /* A running widget refreshes its card every second. Anything older at
       load belongs to a page that is gone: a reload must not bring it back. */
    if (!item || now - (item.updatedAt ?? 0) > 20000) continue;
    next[id] = item;
  }
  return next;
}

const windows: Record<string, LiveWindow> = loadWindows();
const hiddenIds = new Set<string>(parse<string[]>(localStorage.getItem(HIDDEN_KEY), []));
const positions: Record<string, { x: number; y: number }> = parse(
  localStorage.getItem(POS_KEY),
  {},
);

/** The page in this frame, used by the jump back from a card. */
function pagePath(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/(canvas|text)\/[^/]+/);
  return match ? match[0] : null;
}

export function liveWindows(): LiveWindow[] {
  /* A fixed order, so a window never swaps its slot while it updates. */
  return Object.values(windows).sort((a, b) => a.id.localeCompare(b.id));
}

export function liveWindowHidden(id: string) {
  return hiddenIds.has(id);
}

export function hideLiveWindow(id: string) {
  hiddenIds.add(id);
  store(HIDDEN_KEY, [...hiddenIds]);
  emit();
}

export function liveWindowPos(id: string) {
  return positions[id] ?? null;
}

export function setLiveWindowPos(id: string, pos: { x: number; y: number }) {
  positions[id] = pos;
  store(POS_KEY, positions);
}

function sameWindow(a: LiveWindow, b: LiveWindow) {
  /* The source can be a data URL of many megabytes: compare the reference,
     not the text. */
  if (a.src !== b.src) return false;
  const strip = (item: LiveWindow) => ({ ...item, updatedAt: 0, src: undefined });
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

/** Publish the state of a running widget, or remove its card. */
export function writeLiveWindow(
  id: string,
  fields: LiveWindowFields | null,
  src?: string,
) {
  if (!fields) {
    if (!windows[id]) return;
    delete windows[id];
    hiddenIds.delete(id);
    store(WINDOWS_KEY, savedWindows());
    store(HIDDEN_KEY, [...hiddenIds]);
    broadcast(id, null);
    emit();
    return;
  }
  const next: LiveWindow = {
    ...fields,
    ...(src !== undefined ? { src } : {}),
    id,
    path: pagePath(),
    updatedAt: Date.now(),
  };
  const prev = windows[id];
  if (prev && sameWindow(prev, next)) {
    prev.updatedAt = next.updatedAt;
    return;
  }
  windows[id] = next;
  store(WINDOWS_KEY, savedWindows());
  broadcast(id, next);
  emit();
}

/** Cards of widgets that ended while nobody watched them go. */
function sweepWindows() {
  const now = Date.now();
  let changed = false;
  for (const [id, item] of Object.entries(windows)) {
    if (item.endsAt && now - item.endsAt > 4000) {
      delete windows[id];
      hiddenIds.delete(id);
      changed = true;
    } else if (now - item.updatedAt > STALE_MS) {
      delete windows[id];
      hiddenIds.delete(id);
      changed = true;
    }
  }
  if (changed) {
    store(WINDOWS_KEY, savedWindows());
    store(HIDDEN_KEY, [...hiddenIds]);
    emit();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== WINDOWS_KEY && event.key !== HIDDEN_KEY) return;
    const loaded = loadWindows();
    for (const [id, win] of Object.entries(loaded)) {
      /* The saved record has no big media source. Keep the one in memory. */
      const prev = windows[id];
      if (prev?.src && !win.src) win.src = prev.src;
    }
    for (const id of Object.keys(windows)) delete windows[id];
    Object.assign(windows, loaded);
    hiddenIds.clear();
    for (const id of parse<string[]>(localStorage.getItem(HIDDEN_KEY), [])) hiddenIds.add(id);
    emit();
  });
  window.addEventListener('pagehide', () => store(WINDOWS_KEY, savedWindows()));
  window.setInterval(sweepWindows, 16000);
}

/**
 * Keep one card in step with a widget. Pass `null` to take the card away.
 * Nothing is removed when the widget unmounts: a running clock stays visible
 * on the other pages.
 */
export function useLiveWindow(
  id: string,
  fields: LiveWindowFields | null,
  /** Kept apart from the fields: it can be a very long data URL. */
  src?: string,
) {
  const key = fields ? JSON.stringify(fields) : '';
  useEffect(() => {
    writeLiveWindow(id, key ? (JSON.parse(key) as LiveWindowFields) : null, src);
  }, [id, key, src]);
}

/** Report whether this widget is running. Both copies call this. */
export function useLiveEntry(el: WidgetElement, running: boolean) {
  useEffect(() => {
    refs.set(el.id, (refs.get(el.id) ?? 0) + 1);
    return () => {
      const left = (refs.get(el.id) ?? 1) - 1;
      if (left > 0) {
        refs.set(el.id, left);
        return;
      }
      refs.delete(el.id);
      entries.delete(el.id);
      nodes.delete(el.id);
      emit();
    };
  }, [el.id]);
  useEffect(() => {
    const entry = entries.get(el.id);
    if (entry) {
      entry.el = el;
      entry.running = running;
    } else {
      entries.set(el.id, { id: el.id, el, running, node: nodes.get(el.id) });
    }
    emit();
  }, [el, running]);
}
