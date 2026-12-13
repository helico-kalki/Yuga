import { useEffect, useState } from 'react';

export interface Palette {
  id: string;
  name: string;
  background: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  /** Bright ink for the highlighter tool. */
  highlight: string;
  dark: boolean;
  /** User-created palettes can be edited and removed. */
  custom?: boolean;
}

export type PaletteInput = Pick<
  Palette,
  'name' | 'background' | 'surface' | 'ink' | 'muted' | 'accent' | 'highlight'
>;

export const PALETTES: Palette[] = [
  {
    id: 'mono',
    name: 'Mono',
    background: '#FFFFFF',
    surface: '#F2F2F1',
    ink: '#0A0A0A',
    muted: '#6E6E6E',
    accent: '#0A0A0A',
    highlight: '#FFF176',
    dark: false,
  },
  {
    id: 'ink',
    name: 'Ink',
    background: '#0A0A0A',
    surface: '#181818',
    ink: '#FAFAFA',
    muted: '#8C8C8C',
    accent: '#FFFFFF',
    highlight: '#FFE66D',
    dark: true,
  },
  {
    id: 'paper',
    name: 'Paper',
    background: '#F6F1E8',
    surface: '#E8DFD0',
    ink: '#1B1712',
    muted: '#7A7063',
    accent: '#B4472A',
    highlight: '#FFD54F',
    dark: false,
  },
  {
    id: 'cobalt',
    name: 'Cobalt',
    background: '#0A1120',
    surface: '#141E32',
    ink: '#F1F6FF',
    muted: '#8DA0BE',
    accent: '#5B8CFF',
    highlight: '#7FE0FF',
    dark: true,
  },
  {
    id: 'forest',
    name: 'Forest',
    background: '#0B1A13',
    surface: '#13261C',
    ink: '#EDF6F0',
    muted: '#88A899',
    accent: '#5FE0A0',
    highlight: '#A5F5C0',
    dark: true,
  },
  {
    id: 'clay',
    name: 'Clay',
    background: '#E9DED2',
    surface: '#D7C8B7',
    ink: '#291F18',
    muted: '#7C6A5A',
    accent: '#9A4B2F',
    highlight: '#FFC56B',
    dark: false,
  },
  {
    id: 'signal',
    name: 'Signal',
    background: '#0C0C0E',
    surface: '#18181C',
    ink: '#F6F6F8',
    muted: '#8B8B94',
    accent: '#FF5C38',
    highlight: '#FFD166',
    dark: true,
  },
  {
    id: 'rose',
    name: 'Rose',
    background: '#FBF1F2',
    surface: '#F2DEE1',
    ink: '#1F141A',
    muted: '#8B6C74',
    accent: '#C4244E',
    highlight: '#FF9EC4',
    dark: false,
  },
  {
    id: 'sky',
    name: 'Sky',
    background: '#F0F4F8',
    surface: '#DFE7F0',
    ink: '#101720',
    muted: '#657687',
    accent: '#1F6FEB',
    highlight: '#8FD3FF',
    dark: false,
  },
  {
    id: 'slate',
    name: 'Slate',
    background: '#2B3038',
    surface: '#383E47',
    ink: '#F5F7F9',
    muted: '#A8AFB9',
    accent: '#FFC24B',
    highlight: '#FFE27A',
    dark: true,
  },
];

const CUSTOM_KEY = 'yuga:palettes';
const PALETTE_EVENT = 'yuga:palettes-changed';
const HEX = /^#[0-9a-f]{6}$/i;
const FALLBACK: PaletteInput = {
  name: 'Eigene Palette',
  background: '#F6F1E8',
  surface: '#E8DFD0',
  ink: '#1B1712',
  muted: '#7A7063',
  accent: '#B4472A',
  highlight: '#FFD54F',
};

let customCache: Palette[] | null = null;

const hex = (value: unknown, fallback: string): string =>
  typeof value === 'string' && HEX.test(value.trim())
    ? value.trim().toUpperCase()
    : fallback;

const brightness = (color: string): number => {
  const value = color.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const raw = parseInt(value.slice(offset, offset + 2), 16) / 255;
    return raw <= 0.03928 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
};

const normalizePalette = (
  input: Partial<Palette> & { id?: string },
  id: string,
): Palette => {
  const background = hex(input.background, FALLBACK.background);
  return {
    id,
    name: (input.name ?? FALLBACK.name).trim().slice(0, 40) || FALLBACK.name,
    background,
    surface: hex(input.surface, FALLBACK.surface),
    ink: hex(input.ink, FALLBACK.ink),
    muted: hex(input.muted, FALLBACK.muted),
    accent: hex(input.accent, FALLBACK.accent),
    highlight: hex(input.highlight, FALLBACK.highlight),
    dark: brightness(background) < 0.42,
    custom: true,
  };
};

const readCustom = (): Palette[] => {
  if (customCache) return customCache;
  if (typeof window === 'undefined') {
    customCache = [];
    return customCache;
  }
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CUSTOM_KEY) ?? '[]');
    customCache = Array.isArray(parsed)
      ? parsed
          .filter(
            (item): item is Partial<Palette> & { id: string } =>
              !!item &&
              typeof item === 'object' &&
              typeof (item as { id?: unknown }).id === 'string' &&
              (item as { id: string }).id.startsWith('custom-'),
          )
          .map((item) => normalizePalette(item, item.id))
      : [];
  } catch {
    customCache = [];
  }
  return customCache;
};

const writeCustom = (list: Palette[]) => {
  customCache = list;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
    } catch {
      /* a blocked storage must not break the editor */
    }
    window.dispatchEvent(new Event(PALETTE_EVENT));
  }
};

/** Built-in palettes followed by the user's saved palettes. */
export const getPalettes = (): Palette[] => [...PALETTES, ...readCustom()];

export const paletteById = (id: string): Palette =>
  getPalettes().find((p) => p.id === id) ?? PALETTES[0];

export const isCustomPalette = (id: string): boolean =>
  readCustom().some((p) => p.id === id);

export function createCustomPalette(input: PaletteInput): Palette {
  const id = `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const palette = normalizePalette(input, id);
  writeCustom([...readCustom(), palette]);
  return palette;
}

export function updateCustomPalette(id: string, input: PaletteInput): Palette | null {
  const list = readCustom();
  const index = list.findIndex((p) => p.id === id);
  if (index < 0) return null;
  const palette = normalizePalette(input, id);
  const next = [...list];
  next[index] = palette;
  writeCustom(next);
  return palette;
}

export function deleteCustomPalette(id: string): void {
  writeCustom(readCustom().filter((p) => p.id !== id));
}

/** Re-render when custom palettes are added, edited or removed. */
export function usePalettes(): Palette[] {
  const [palettes, setPalettes] = useState<Palette[]>(getPalettes);
  useEffect(() => {
    const sync = () => setPalettes(getPalettes());
    const onStorage = (event: StorageEvent) => {
      if (event.key !== CUSTOM_KEY) return;
      customCache = null;
      sync();
    };
    window.addEventListener(PALETTE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PALETTE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return palettes;
}

/** A `#rrggbb` colour at 0–1 opacity, as `rgba()`. Other values pass through. */
export function withAlpha(color: string, alpha = 1): string {
  if (alpha >= 1 || color === 'transparent') return color;
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return color;
  const value = parseInt(match[1], 16);
  const round = Math.round(Math.min(1, Math.max(0, alpha)) * 1000) / 1000;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${round})`;
}

export const SWATCHES = [
  '#000000',
  '#171717',
  '#404040',
  '#737373',
  '#A3A3A3',
  '#E5E5E5',
  '#FFFFFF',
  '#F5B23D',
  '#E8632C',
  '#D93636',
  '#C4244E',
  '#8B5CF6',
  '#5B8CFF',
  '#1F6FEB',
  '#30B5A6',
  '#5FE0A0',
  '#7BA05B',
  '#B4472A',
];
