export interface Palette {
  id: string;
  name: string;
  background: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  dark: boolean;
}

export const PALETTES: Palette[] = [
  {
    id: 'mono',
    name: 'Mono',
    background: '#FFFFFF',
    surface: '#F2F2F1',
    ink: '#0A0A0A',
    muted: '#6E6E6E',
    accent: '#0A0A0A',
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
    dark: true,
  },
];

export const paletteById = (id: string): Palette =>
  PALETTES.find((p) => p.id === id) ?? PALETTES[0];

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
