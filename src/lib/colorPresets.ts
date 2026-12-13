import { useEffect, useState } from 'react';

const KEY = 'yuga:color-presets';
const EVENT = 'yuga:color-presets-changed';
const HEX = /^#[0-9a-f]{6}$/i;
/** The oldest presets fall out once the list reaches this length. */
const LIMIT = 30;

let cache: string[] | null = null;

const clean = (list: string[]): string[] => {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const item of list) {
    if (!HEX.test(item)) continue;
    const color = item.toUpperCase();
    if (seen.has(color)) continue;
    seen.add(color);
    next.push(color);
  }
  return next.slice(-LIMIT);
};

export const getColorPresets = (): string[] => {
  if (cache) return cache;
  if (typeof window === 'undefined') {
    cache = [];
    return cache;
  }
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    cache = Array.isArray(parsed)
      ? clean(parsed.filter((item): item is string => typeof item === 'string'))
      : [];
  } catch {
    cache = [];
  }
  return cache;
};

const write = (list: string[]) => {
  cache = clean(list);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      /* a blocked storage must not break the picker */
    }
    window.dispatchEvent(new Event(EVENT));
  }
};

/** Saves a colour as `#RRGGBB`; duplicates move nothing and keep the set tidy. */
export function addColorPreset(color: string): void {
  const value = color.trim().toUpperCase();
  if (!HEX.test(value)) return;
  write([...getColorPresets(), value]);
}

export function removeColorPreset(color: string): void {
  const value = color.trim().toUpperCase();
  write(getColorPresets().filter((item) => item !== value));
}

/** Presets shared by the Pix and Canvas colour pickers. */
export function useColorPresets(): string[] {
  const [presets, setPresets] = useState<string[]>(getColorPresets);
  useEffect(() => {
    const sync = () => setPresets(getColorPresets());
    const onStorage = (event: StorageEvent) => {
      if (event.key !== KEY) return;
      cache = null;
      sync();
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return presets;
}
