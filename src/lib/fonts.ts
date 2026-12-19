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
  stack:
    group === 'Mono'
      ? `"${family} Variable", "${family}", ui-monospace, SFMono-Regular, monospace`
      : `"${family}", ui-sans-serif, system-ui, sans-serif`,
});

/** The default font of the operating system and its monospace companion. */
const SYSTEM_SANS: FontDef = {
  family: 'System',
  label: 'System',
  group: 'Sans',
  stack: `ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif`,
};
const SYSTEM_MONO: FontDef = {
  family: 'System Mono',
  label: 'System Mono',
  group: 'Mono',
  stack: `ui-monospace, SFMono-Regular, 'Cascadia Mono', Consolas, monospace`,
};

export const FONTS: FontDef[] = [
  {
    family: 'Geist',
    label: 'Geist',
    group: 'Sans',
    stack: `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif`,
  },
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
  s('JetBrains Mono', 'Mono'),
  s('Space Mono', 'Mono'),
  s('DM Mono', 'Mono'),
  SYSTEM_SANS,
  SYSTEM_MONO,
];

/** The five typefaces the text editor offers, all self-hosted or loaded. */
export const TEXT_FONTS: FontDef[] = [
  {
    family: 'Geist',
    label: 'Geist',
    group: 'Sans',
    stack: `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif`,
  },
  s('Lora', 'Serif'),
  {
    family: 'Martian Mono',
    label: 'Martian Mono',
    group: 'Mono',
    stack: `"Martian Mono Variable", "Martian Mono", ui-monospace, monospace`,
  },
  s('JetBrains Mono', 'Mono'),
  s('Special Gothic Expanded One', 'Display'),
  s('Space Grotesk'),
  s('Host Grotesk'),
  s('Lexend'),
  s('Gasoek One', 'Display'),
  s('Goudy Bookletter 1911', 'Serif'),
  {
    family: 'Instrument Serif',
    label: 'Instrument Serif',
    group: 'Serif',
    stack: `"Instrument Serif", ui-serif, Georgia, serif`,
  },
  SYSTEM_SANS,
  SYSTEM_MONO,
];

/**
 * Faces that older documents still store. They now map to the current face,
 * so a stored "Inter" renders and reads as Geist.
 */
const LEGACY_FAMILIES: Record<string, string> = { Inter: 'Geist' };

export const normalizeFont = (family: string) => LEGACY_FAMILIES[family] ?? family;

/**
 * A CSS-safe font-family value. Unquoted family names must be identifiers,
 * so a name like "Goudy Bookletter 1911" is dropped by the browser unless it
 * is quoted.
 */
export const fontFamilyValue = (family: string) => {
  const face = normalizeFont(family);
  return /^[A-Za-z_][\w-]*(?: [A-Za-z_][\w-]*)*$/.test(face) ? face : `"${face}"`;
};

export const fontStack = (family: string) => {
  const face = normalizeFont(family);
  return (
    [...TEXT_FONTS, ...FONTS].find((f) => f.family === face)?.stack ??
    `"${face}", ui-sans-serif, system-ui, sans-serif`
  );
};

export const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 24, 30, 36, 48, 64, 96];
