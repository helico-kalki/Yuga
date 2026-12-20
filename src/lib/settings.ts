import { useEffect, useState } from 'react';
import { fontStack } from './fonts';

export type ThemeMode = 'dark' | 'moderate' | 'light';
export type Language = 'de' | 'en';

export type ShortcutId =
  | 'palette'
  | 'taskbar'
  | 'layout1'
  | 'layout2'
  | 'layout3'
  | 'layout4'
  | 'layout0'
  | 'tabLast'
  | 'tabReopen';

export interface Settings {
  theme: ThemeMode;
  language: Language;
  /** Typeface of the interface text (chosen from the Dox/Canvas font list). */
  uiFont: string;
  /** Typeface of headings and display text in the interface. */
  displayFont: string;
  /** Typeface of the code editor; independent from the interface font. */
  codeFont: string;
  /** Typeface of labels and small technical text in the interface. */
  monoFont: string;
  /** Weight of the interface typeface. */
  fontWeight: number;
  /** Weight of the heading/display typeface. */
  displayFontWeight: number;
  /** Weight of the code typeface; independent from the interface weight. */
  codeFontWeight: number;
  uiScale: number;
  undoLimit: number;
  /** Pen pressure → stroke width: width = base × (min + (max − min) × p^curve). */
  pressureMin: number;
  pressureMax: number;
  pressureCurve: number;
  /** On iPad, ignore finger drawing and accept only a stylus or Apple Pencil. */
  stylusOnlyOnIpad: boolean;
  /** Node snapping radius on the Canvas in screen pixels for the x and y axes. */
  snapRadiusX: number;
  snapRadiusY: number;
  /** Radial distance on screen in which nodes count as snap candidates. */
  snapCandidateRadius: number;
  /** CSS colour filter applied to the OpenStreetMap tiles of the Map app. */
  osmHue: number;
  osmSaturation: number;
  osmBrightness: number;
  osmContrast: number;
  /** Opacity (0–100) of the two reference layers over the satellite map. */
  mapStreetOpacity: number;
  mapLabelOpacity: number;
  /** Opacity (0–100) of the bike overlay when it sits on satellite imagery. */
  mapBikeOpacity: number;
  /** Which values the live navigation records for a saved tour. */
  navCollectSpeed: boolean;
  navCollectAltitude: boolean;
  navCollectAscent: boolean;
  navCollectTimes: boolean;
  shortcuts: Record<ShortcutId, string>;
}

export const SHORTCUT_LABELS: Record<ShortcutId, string> = {
  palette: 'Open the command palette',
  taskbar: 'Toggle the taskbar',
  layout1: 'Desk · 1 Fenster',
  layout2: 'Desk · 2 Fenster',
  layout3: 'Desk · 3 Fenster',
  layout4: 'Desk · 4 Fenster',
  layout0: 'Dateien öffnen',
  tabLast: 'Zuletzt aktiven Tab zeigen',
  tabReopen: 'Reopen the last closed tab',
};

export const SHORTCUT_IDS: ShortcutId[] = [
  'palette',
  'taskbar',
  'layout1',
  'layout2',
  'layout3',
  'layout4',
  'layout0',
  'tabLast',
  'tabReopen',
];

export const DEFAULT_SHORTCUTS: Record<ShortcutId, string> = {
  palette: 'Mod+K',
  taskbar: 'Mod+Shift+Space',
  layout1: 'Mod+Alt+1',
  layout2: 'Mod+Alt+2',
  layout3: 'Mod+Alt+3',
  layout4: 'Mod+Alt+4',
  layout0: 'Mod+Alt+0',
  tabLast: 'Mod+Alt+ArrowLeft',
  tabReopen: 'Mod+Alt+Shift+T',
};

export const DEFAULT_CODE_FONT = 'Martian Mono';
export const DEFAULT_MONO_FONT = 'Martian Mono';
export const DEFAULT_FONT_WEIGHT = 400;
export const DEFAULT_DISPLAY_FONT_WEIGHT = 500;
export const MIN_FONT_WEIGHT = 300;
export const MAX_FONT_WEIGHT = 700;
export const DEFAULT_CODE_FONT_WEIGHT = 400;
export const MIN_CODE_FONT_WEIGHT = 300;
export const MAX_CODE_FONT_WEIGHT = 700;
export const DEFAULT_UI_SCALE = 1.3;
/** Touch screens start at the natural 1:1 size so their layout fits. */
export const DEFAULT_TOUCH_UI_SCALE = 1.0;
export const MIN_UI_SCALE = 1.0;
export const MAX_UI_SCALE = 1.6;
export const DEFAULT_UNDO_LIMIT = 250;
export const MIN_UNDO_LIMIT = 20;
export const MAX_UNDO_LIMIT = 1000;
export const DEFAULT_PRESSURE_MIN = 0.3;
export const DEFAULT_PRESSURE_MAX = 1;
export const DEFAULT_PRESSURE_CURVE = 1;
export const DEFAULT_STYLUS_ONLY_ON_IPAD = false;
export const MIN_PRESSURE_WIDTH = 0.05;
export const MAX_PRESSURE_WIDTH = 1;
export const MIN_PRESSURE_CURVE = 0.25;
export const MAX_PRESSURE_CURVE = 3;
export const DEFAULT_SNAP_RADIUS_X = 12;
export const DEFAULT_SNAP_RADIUS_Y = 12;
export const MIN_SNAP_RADIUS = 0;
export const MAX_SNAP_RADIUS = 500;
export const DEFAULT_SNAP_CANDIDATE_RADIUS = 500;
export const MIN_SNAP_CANDIDATE_RADIUS = 0;
export const MAX_SNAP_CANDIDATE_RADIUS = 1000;
/** Sentinel for an unlimited snap candidate radius. */
export const INFINITE_SNAP_CANDIDATE_RADIUS = -1;
export const DEFAULT_OSM_HUE = 0;
export const DEFAULT_OSM_SATURATION = 95;
export const DEFAULT_OSM_BRIGHTNESS = 100;
export const DEFAULT_OSM_CONTRAST = 105;
export const MIN_OSM_HUE = -180;
export const MAX_OSM_HUE = 180;
export const MIN_OSM_SATURATION = 0;
export const MAX_OSM_SATURATION = 200;
export const MIN_OSM_BRIGHTNESS = 50;
export const MAX_OSM_BRIGHTNESS = 150;
export const MIN_OSM_CONTRAST = 50;
export const MAX_OSM_CONTRAST = 150;
export const DEFAULT_MAP_STREET_OPACITY = 50;
export const DEFAULT_MAP_LABEL_OPACITY = 100;
export const DEFAULT_MAP_BIKE_OPACITY = 50;
export const MIN_MAP_OVERLAY_OPACITY = 0;
export const MAX_MAP_OVERLAY_OPACITY = 100;
export const DEFAULT_NAV_COLLECT_SPEED = true;
export const DEFAULT_NAV_COLLECT_ALTITUDE = true;
export const DEFAULT_NAV_COLLECT_ASCENT = true;
export const DEFAULT_NAV_COLLECT_TIMES = true;

const STORAGE_KEY = 'yuga:settings';
const UPDATED_KEY = 'yuga:settings-updated-at';
const CHANGE_EVENT = 'yuga:settings-changed';
const LOCAL_CHANGE_EVENT = 'yuga:settings-local-change';
const THEME_META = '#070707';
const MODERATE_META = '#1a1a1e';
const LIGHT_META = '#f7f5f1';

const clamp = (value: number) =>
  Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, value));

const clampRange = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const isTheme = (value: unknown): value is ThemeMode =>
  value === 'dark' || value === 'moderate' || value === 'light';

const isLanguage = (value: unknown): value is Language =>
  value === 'de' || value === 'en';



const LEGACY_CODE_FONTS: Record<string, string> = {
  martian: 'Martian Mono',
  jetbrains: 'JetBrains Mono',
  system: 'System Mono',
};

/** Old single interface-font presets, split into text and heading faces. */
const LEGACY_FONT_PAIRS: Record<string, [string, string]> = {
  geist: ['Geist', 'Martian Mono'],
  geistOnly: ['Geist', 'Geist'],
  geistGrotesk: ['Geist', 'Space Grotesk'],
  monoMartian: ['JetBrains Mono', 'Martian Mono'],
  grotesk: ['JetBrains Mono', 'Martian Mono'],
  martian: ['JetBrains Mono', 'Martian Mono'],
  mono: ['JetBrains Mono', 'Martian Mono'],
  system: ['Geist', 'Geist'],
};
const DEFAULT_UI_FONT = 'Geist';
const DEFAULT_DISPLAY_FONT = 'Geist';
const OLD_DEFAULT_MONO_FONT = 'JetBrains Mono';
const OLD_DEFAULT_DISPLAY_FONT = 'Martian Mono';
const FONT_DEFAULTS_MIGRATION_KEY = 'yuga:settings-font-defaults-v2';
const DISPLAY_WEIGHT_MIGRATION_KEY = 'yuga:settings-display-weight-v1';
const TOUCH_SCALE_MIGRATION_KEY = 'yuga:settings-touch-scale-v1';

/** True on iPad and iPadOS, including Safari's desktop-class user agent. */
export const isIPad = () =>
  typeof navigator !== 'undefined' &&
  (/iPad/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** True on phones and tablets, which use the full viewport at 1:1. */
export const isTouchUi = () =>
  isIPad() ||
  (typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches);

/** Default UI scale of this device: touch screens use 1:1, desktop 1.3. */
export const defaultUiScale = () =>
  isTouchUi() ? DEFAULT_TOUCH_UI_SCALE : DEFAULT_UI_SCALE;

/** Move workspaces that still hold the old default faces to the new defaults once. */
const migrateOldFontDefaults = (input: unknown): unknown => {
  if (!input || typeof input !== 'object') return input;
  const record = input as Partial<Settings>;
  if (
    record.monoFont !== OLD_DEFAULT_MONO_FONT &&
    record.displayFont !== OLD_DEFAULT_DISPLAY_FONT
  ) {
    return input;
  }
  return {
    ...record,
    monoFont:
      record.monoFont === OLD_DEFAULT_MONO_FONT ? DEFAULT_MONO_FONT : record.monoFont,
    displayFont:
      record.displayFont === OLD_DEFAULT_DISPLAY_FONT
        ? DEFAULT_DISPLAY_FONT
        : record.displayFont,
  };
};

/** Lift the old 400 heading weight to the new 500 default once. */
const migrateOldDisplayWeight = (input: unknown): unknown => {
  if (!input || typeof input !== 'object') return input;
  const record = input as Partial<Settings>;
  if (record.displayFontWeight !== DEFAULT_FONT_WEIGHT) return input;
  return { ...record, displayFontWeight: DEFAULT_DISPLAY_FONT_WEIGHT };
};

/** Touch devices that still hold the old desktop default move to 1:1 once. */
const migrateTouchUiScale = (input: unknown): unknown => {
  if (!isTouchUi() || !input || typeof input !== 'object') return input;
  const record = input as Partial<Settings>;
  if (
    typeof record.uiScale === 'number' &&
    Math.abs(record.uiScale - DEFAULT_UI_SCALE) < 0.001
  ) {
    return { ...record, uiScale: DEFAULT_TOUCH_UI_SCALE };
  }
  return input;
};

const normalizeFamily = (value: unknown, fallback: string) =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

const normalize = (raw: unknown): Settings => {
  const input =
    raw && typeof raw === 'object' ? (raw as Partial<Settings>) : {};
  const shortcuts = { ...DEFAULT_SHORTCUTS };
  if (input.shortcuts && typeof input.shortcuts === 'object') {
    for (const id of SHORTCUT_IDS) {
      const value = (input.shortcuts as Record<string, unknown>)[id];
      if (typeof value === 'string' && value.trim()) shortcuts[id] = value;
    }
  }
  if (shortcuts.tabReopen === 'Mod+Alt+T') shortcuts.tabReopen = DEFAULT_SHORTCUTS.tabReopen;
  const legacyFont = LEGACY_FONT_PAIRS[String((input as { font?: unknown }).font ?? '')];
  const legacyCodeFont = LEGACY_CODE_FONTS[String(input.codeFont ?? '')];
  const legacyMonoFont = LEGACY_CODE_FONTS[String(input.monoFont ?? '')];
  return {
    theme: isTheme(input.theme) ? input.theme : 'dark',
    language: isLanguage(input.language) ? input.language : 'en',
    uiFont: normalizeFamily(legacyFont?.[0] ?? input.uiFont, DEFAULT_UI_FONT),
    displayFont: normalizeFamily(legacyFont?.[1] ?? input.displayFont, DEFAULT_DISPLAY_FONT),
    codeFont: normalizeFamily(legacyCodeFont ?? input.codeFont, DEFAULT_CODE_FONT),
    monoFont: normalizeFamily(legacyMonoFont ?? input.monoFont, DEFAULT_MONO_FONT),
    fontWeight: clampRange(
      input.fontWeight,
      MIN_FONT_WEIGHT,
      MAX_FONT_WEIGHT,
      DEFAULT_FONT_WEIGHT,
    ),
    displayFontWeight: clampRange(
      input.displayFontWeight,
      MIN_FONT_WEIGHT,
      MAX_FONT_WEIGHT,
      DEFAULT_DISPLAY_FONT_WEIGHT,
    ),
    codeFontWeight: clampRange(
      input.codeFontWeight,
      MIN_CODE_FONT_WEIGHT,
      MAX_CODE_FONT_WEIGHT,
      DEFAULT_CODE_FONT_WEIGHT,
    ),
    uiScale: (() => {
      if (typeof input.uiScale !== 'number' || !Number.isFinite(input.uiScale)) {
        return defaultUiScale();
      }
      /* 1.14 was the old default, not a deliberate choice: lift it once. */
      if (Math.abs(input.uiScale - 1.14) < 0.001) return defaultUiScale();
      return clamp(input.uiScale);
    })(),
    undoLimit:
      typeof input.undoLimit === 'number' && Number.isFinite(input.undoLimit)
        ? Math.min(
            MAX_UNDO_LIMIT,
            Math.max(MIN_UNDO_LIMIT, Math.round(input.undoLimit)),
          )
        : DEFAULT_UNDO_LIMIT,
    pressureMin: clampRange(
      input.pressureMin,
      MIN_PRESSURE_WIDTH,
      MAX_PRESSURE_WIDTH,
      DEFAULT_PRESSURE_MIN,
    ),
    pressureMax: clampRange(
      input.pressureMax,
      MIN_PRESSURE_WIDTH,
      MAX_PRESSURE_WIDTH,
      DEFAULT_PRESSURE_MAX,
    ),
    pressureCurve: clampRange(
      input.pressureCurve,
      MIN_PRESSURE_CURVE,
      MAX_PRESSURE_CURVE,
      DEFAULT_PRESSURE_CURVE,
    ),
    stylusOnlyOnIpad:
      typeof input.stylusOnlyOnIpad === 'boolean'
        ? input.stylusOnlyOnIpad
        : DEFAULT_STYLUS_ONLY_ON_IPAD,
    snapRadiusX: clampRange(
      /* 300 was the old default and made snapping grab everything: reset it once. */
      input.snapRadiusX === 300 ? DEFAULT_SNAP_RADIUS_X : input.snapRadiusX,
      MIN_SNAP_RADIUS,
      MAX_SNAP_RADIUS,
      DEFAULT_SNAP_RADIUS_X,
    ),
    snapRadiusY: clampRange(
      input.snapRadiusY === 300 ? DEFAULT_SNAP_RADIUS_Y : input.snapRadiusY,
      MIN_SNAP_RADIUS,
      MAX_SNAP_RADIUS,
      DEFAULT_SNAP_RADIUS_Y,
    ),
    snapCandidateRadius:
      /* 160 was the old default: move it to the new default once. */
      input.snapCandidateRadius === 160
        ? DEFAULT_SNAP_CANDIDATE_RADIUS
        : input.snapCandidateRadius === INFINITE_SNAP_CANDIDATE_RADIUS
          ? INFINITE_SNAP_CANDIDATE_RADIUS
          : clampRange(
              input.snapCandidateRadius,
              MIN_SNAP_CANDIDATE_RADIUS,
              MAX_SNAP_CANDIDATE_RADIUS,
              DEFAULT_SNAP_CANDIDATE_RADIUS,
            ),
    osmHue: clampRange(
      input.osmHue,
      MIN_OSM_HUE,
      MAX_OSM_HUE,
      DEFAULT_OSM_HUE,
    ),
    osmSaturation: clampRange(
      input.osmSaturation,
      MIN_OSM_SATURATION,
      MAX_OSM_SATURATION,
      DEFAULT_OSM_SATURATION,
    ),
    osmBrightness: clampRange(
      input.osmBrightness,
      MIN_OSM_BRIGHTNESS,
      MAX_OSM_BRIGHTNESS,
      DEFAULT_OSM_BRIGHTNESS,
    ),
    osmContrast: clampRange(
      input.osmContrast,
      MIN_OSM_CONTRAST,
      MAX_OSM_CONTRAST,
      DEFAULT_OSM_CONTRAST,
    ),
    mapStreetOpacity: clampRange(
      input.mapStreetOpacity,
      MIN_MAP_OVERLAY_OPACITY,
      MAX_MAP_OVERLAY_OPACITY,
      DEFAULT_MAP_STREET_OPACITY,
    ),
    mapLabelOpacity: clampRange(
      input.mapLabelOpacity,
      MIN_MAP_OVERLAY_OPACITY,
      MAX_MAP_OVERLAY_OPACITY,
      DEFAULT_MAP_LABEL_OPACITY,
    ),
    mapBikeOpacity: clampRange(
      input.mapBikeOpacity,
      MIN_MAP_OVERLAY_OPACITY,
      MAX_MAP_OVERLAY_OPACITY,
      DEFAULT_MAP_BIKE_OPACITY,
    ),
    navCollectSpeed:
      typeof input.navCollectSpeed === 'boolean'
        ? input.navCollectSpeed
        : DEFAULT_NAV_COLLECT_SPEED,
    navCollectAltitude:
      typeof input.navCollectAltitude === 'boolean'
        ? input.navCollectAltitude
        : DEFAULT_NAV_COLLECT_ALTITUDE,
    navCollectAscent:
      typeof input.navCollectAscent === 'boolean'
        ? input.navCollectAscent
        : DEFAULT_NAV_COLLECT_ASCENT,
    navCollectTimes:
      typeof input.navCollectTimes === 'boolean'
        ? input.navCollectTimes
        : DEFAULT_NAV_COLLECT_TIMES,
    shortcuts,
  };
};

/** Shared mapping from pen pressure (0–1) to stroke width for a base size. */
/** CSS filter for OSM tiles; returns `undefined` when the colours are stock. */
export function osmTileFilter(settings: Settings = getSettings()): string | undefined {
  const parts: string[] = [];
  if (settings.osmHue !== DEFAULT_OSM_HUE) parts.push(`hue-rotate(${settings.osmHue}deg)`);
  if (settings.osmSaturation !== DEFAULT_OSM_SATURATION) {
    parts.push(`saturate(${settings.osmSaturation}%)`);
  }
  if (settings.osmBrightness !== DEFAULT_OSM_BRIGHTNESS) {
    parts.push(`brightness(${settings.osmBrightness}%)`);
  }
  if (settings.osmContrast !== DEFAULT_OSM_CONTRAST) {
    parts.push(`contrast(${settings.osmContrast}%)`);
  }
  return parts.length ? parts.join(' ') : undefined;
}

/** True when iPad drawing ignores touch and accepts only a stylus. */
export const isStylusOnlyOnIpad = () =>
  getSettings().stylusOnlyOnIpad && isIPad();

export function pressureWidth(base: number, pressure: number): number {
  const { pressureMin, pressureMax, pressureCurve } = getSettings();
  const p = Math.min(1, Math.max(0, pressure));
  const shaped = Math.pow(p, pressureCurve);
  return Math.max(
    0.5,
    base * (pressureMin + (pressureMax - pressureMin) * shaped),
  );
}

let current: Settings | null = null;
let initialized = false;

export function getSettings(): Settings {
  if (current) return current;
  if (typeof window === 'undefined') return normalize(null);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    let parsed: unknown = raw ? JSON.parse(raw) : null;
    let migrated = false;
    try {
      const migrations = [
        { key: FONT_DEFAULTS_MIGRATION_KEY, run: migrateOldFontDefaults },
        { key: DISPLAY_WEIGHT_MIGRATION_KEY, run: migrateOldDisplayWeight },
        { key: TOUCH_SCALE_MIGRATION_KEY, run: migrateTouchUiScale },
      ];
      for (const migration of migrations) {
        if (window.localStorage.getItem(migration.key)) continue;
        window.localStorage.setItem(migration.key, '1');
        if (!raw) continue;
        const next = migration.run(parsed);
        if (next !== parsed) {
          parsed = next;
          migrated = true;
        }
      }
    } catch {
      /* a blocked storage must not break reading the settings */
    }
    current = normalize(parsed);
    if (migrated) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
        window.localStorage.setItem(UPDATED_KEY, String(Date.now()));
      } catch {
        /* a blocked storage must not break the controls */
      }
    }
  } catch {
    current = normalize(null);
  }
  return current;
}

function apply(settings: Settings) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.style.setProperty('--sans', fontStack(settings.uiFont));
  root.style.setProperty('--display', fontStack(settings.displayFont));
  root.style.setProperty('--code-mono', fontStack(settings.codeFont));
  root.style.setProperty('--mono', fontStack(settings.monoFont));
  root.lang = settings.language;
  root.style.colorScheme = settings.theme === 'light' ? 'light' : 'dark';
  /* An iframe is already scaled by the desk host; scaling it again would
     double every screen. Only the outermost document owns the UI scale.
     Touch devices use the same per-device setting as desktop. */
  const top = window.self === window.top;
  root.style.setProperty('--ui', top ? String(settings.uiScale) : '1');
  root.style.setProperty('--font-weight', String(settings.fontWeight));
  const weight = (delta: number) =>
    String(Math.min(900, settings.fontWeight + delta));
  root.style.setProperty('--fw-medium', weight(100));
  root.style.setProperty('--fw-semibold', weight(200));
  root.style.setProperty('--fw-bold', weight(300));
  root.style.setProperty('--display-font-weight', String(settings.displayFontWeight));
  const displayWeight = (delta: number) =>
    String(Math.min(900, settings.displayFontWeight + delta));
  root.style.setProperty('--display-fw-medium', displayWeight(100));
  root.style.setProperty('--display-fw-semibold', displayWeight(200));
  root.style.setProperty('--display-fw-bold', displayWeight(300));
  root.style.setProperty('--code-font-weight', String(settings.codeFontWeight));

  const icon = document.getElementById('app-icon');
  if (icon) {
    icon.setAttribute(
      'href',
      settings.theme === 'light' ? '/yuga.svg' : '/yuga-dark.svg',
    );
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute(
      'content',
      settings.theme === 'light'
        ? LIGHT_META
        : settings.theme === 'moderate'
          ? MODERATE_META
          : THEME_META,
    );
  }
}

function save(settings: Settings, remoteAt?: number) {
  current = settings;
  const at = remoteAt ?? Date.now();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      window.localStorage.setItem(UPDATED_KEY, String(at));
    } catch {
      /* a blocked storage must not break the controls */
    }
  }
  apply(settings);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    /* Cloud sync listens to this and pushes the settings record. Remote
       changes pass their timestamp and must not echo back to the cloud. */
    if (remoteAt === undefined) {
      window.dispatchEvent(new CustomEvent(LOCAL_CHANGE_EVENT, { detail: { at } }));
    }
  }
}

/** Settings are stored in English and shared; UI scale stays per device. */
const SHARED_SETTINGS_OMIT = new Set<keyof Settings>(['uiScale']);

/** Current settings JSON and local change time for cloud sync. */
export function getSettingsForSync(): { value: string; ts: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    const ts = Number(window.localStorage.getItem(UPDATED_KEY)) || 0;
    /* Send the normalized settings, never legacy ids such as `martian`.
       The UI scale differs per device, so it never leaves the device. */
    const settings = getSettings();
    const shared: Partial<Settings> = { ...settings };
    for (const key of SHARED_SETTINGS_OMIT) delete shared[key];
    return { value: JSON.stringify(shared), ts };
  } catch {
    return null;
  }
}

/** Apply the settings record from another device without pushing it back. */
export function applyRemoteSettings(raw: string, updatedAt: number) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== 'object') return;
  /* Keep the local UI scale: screen size and touch input differ per device. */
  const localScale = getSettings().uiScale;
  save(
    normalize({ ...(parsed as Partial<Settings>), uiScale: localScale }),
    updatedAt,
  );
}

export function updateSettings(
  patch: Partial<Omit<Settings, 'shortcuts'>> & {
    shortcuts?: Partial<Record<ShortcutId, string>>;
  },
) {
  const previous = getSettings();
  save(
    normalize({
      ...previous,
      ...patch,
      shortcuts: { ...previous.shortcuts, ...patch.shortcuts },
    }),
  );
}

export function resetShortcuts() {
  updateSettings({ shortcuts: DEFAULT_SHORTCUTS });
}

/** Install persistence listeners and apply the stored settings once. */
export function initSettings() {
  apply(getSettings());
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  const sync = () => {
    current = null;
    apply(getSettings());
  };
  window.addEventListener(CHANGE_EVENT, sync);
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) sync();
  });
}

export function useSettings(): Settings {
  const [settings, setSettings] = useState<Settings>(getSettings);
  useEffect(() => {
    const sync = () => setSettings(getSettings());
    window.addEventListener(CHANGE_EVENT, sync);
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        current = null;
        sync();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return settings;
}

const MODIFIERS = new Set(['Control', 'Meta', 'Shift', 'Alt']);

const eventKey = (event: KeyboardEvent): string | null => {
  if (!event.key || MODIFIERS.has(event.key)) return null;
  if (event.key === ' ') return 'Space';
  if (event.key === '+') return 'Plus';
  if (event.key.length === 1) return event.key.toUpperCase();
  return event.key;
};

/** Turn a keydown into the canonical combo used by the settings store. */
export function shortcutFromEvent(event: KeyboardEvent): string | null {
  const key = eventKey(event);
  if (!key) return null;
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Mod');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

export function matchesShortcut(event: KeyboardEvent, combo: string): boolean {
  const key = eventKey(event);
  if (!key) return false;
  const parts = combo.split('+');
  const expected = parts.pop();
  if (!expected || expected.toLowerCase() !== key.toLowerCase()) return false;
  const mod = parts.includes('Mod');
  const alt = parts.includes('Alt');
  const shift = parts.includes('Shift');
  return (
    (event.ctrlKey || event.metaKey) === mod &&
    event.altKey === alt &&
    event.shiftKey === shift
  );
}

export const isMac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/** Human-readable key chips, e.g. ["Strg", "Shift", "Leertaste"]. */
export function shortcutKeys(combo: string, language: Language = 'de'): string[] {
  const mac = isMac();
  return combo.split('+').map((part) => {
    if (part === 'Mod') return mac ? '⌘' : language === 'en' ? 'Ctrl' : 'Strg';
    if (part === 'Alt') return mac ? '⌥' : 'Alt';
    if (part === 'Shift') return mac ? '⇧' : 'Shift';
    if (part === 'Space') return language === 'en' ? 'Space' : 'Leertaste';
    if (part === 'Plus') return '+';
    return part;
  });
}

export function formatShortcut(combo: string, language: Language = 'de'): string {
  return shortcutKeys(combo, language).join(' + ');
}

/** At least one non-shift modifier, so a shortcut cannot hijack plain typing. */
export function shortcutIsSafe(combo: string): boolean {
  return /(^|\+)Mod(\+|$)/.test(combo) || /(^|\+)Alt(\+|$)/.test(combo);
}
