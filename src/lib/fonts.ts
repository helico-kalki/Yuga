export interface FontDef {
  family: string;
  label: string;
  group: 'Sans' | 'Serif' | 'Mono' | 'Display';
  stack: string;
}

const s = (family: string, group: FontDef['group'] = 'Sans', label = family): FontDef => ({
  family,
  label,
  group,
  stack: `"${family}", ui-sans-serif, system-ui, sans-serif`,
});

export const FONTS: FontDef[] = [
  s('Inter'),
  s('Manrope'),
  s('DM Sans'),
  s('Plus Jakarta Sans'),
  s('Space Grotesk'),
  s('Sora'),
  s('Work Sans'),
  s('Figtree'),
  s('Lexend'),
  s('Public Sans'),
  s('Instrument Sans'),
  s('Onest'),
  s('Outfit', 'Sans'),
  s('Lora', 'Serif'),
  s('Crimson Pro', 'Serif'),
  s('Source Serif 4', 'Serif'),
  s('Newsreader', 'Serif'),
  s('Libre Baskerville', 'Serif'),
  s('Instrument Serif', 'Display'),
  s('JetBrains Mono', 'Mono'),
  s('Space Mono', 'Mono'),
  s('DM Mono', 'Mono'),
];

export const fontStack = (family: string) =>
  FONTS.find((f) => f.family === family)?.stack ??
  `"${family}", ui-sans-serif, system-ui, sans-serif`;

export const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 24, 30, 36, 48, 64, 96];
